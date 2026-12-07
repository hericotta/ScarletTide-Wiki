use crate::contract::{ArtifactRecord, InputRecord, Issue, Severity};
use crate::sums;
use serde_json::json;
use sha2::{Digest, Sha256};
use std::fs;
use std::io::{ErrorKind, Read};
use std::path::{Component, Path, PathBuf};

struct ManifestSpec {
    manifest: &'static str,
    base: &'static str,
    role: &'static str,
}

// The primary manifest stores repository-relative paths. The secondary
// manifest stores paths relative to data/secondary. Keeping those bases
// explicit avoids guessing from an entry's prefix.
const MANIFESTS: [ManifestSpec; 2] = [
    ManifestSpec {
        manifest: "data/source/SHA256SUMS",
        base: ".",
        role: "source",
    },
    ManifestSpec {
        manifest: "data/secondary/SHA256SUMS",
        base: "data/secondary",
        role: "secondary",
    },
];

#[derive(Debug, Clone)]
pub struct VerifyOutcome {
    pub inputs: Vec<InputRecord>,
    pub outputs: Vec<ArtifactRecord>,
    pub summary: serde_json::Value,
    pub errors: Vec<Issue>,
    pub warnings: Vec<Issue>,
}

pub fn verify(root: &Path) -> VerifyOutcome {
    let mut inputs = Vec::new();
    let outputs = Vec::new();
    let mut errors = Vec::new();
    let mut warnings = Vec::new();
    let mut counts = Counts::default();

    if !root.is_dir() {
        errors.push(
            Issue::error(
                "ROOT_NOT_FOUND",
                format!(
                    "The repository root does not exist or is not a directory: {}",
                    root.display()
                ),
            )
            .with_path(root.display().to_string()),
        );
        return finish(inputs, outputs, errors, warnings, counts);
    }

    for spec in MANIFESTS {
        counts.manifests += 1;
        let manifest_path = root.join(spec.manifest);
        let manifest_display = spec.manifest.to_string();
        let bytes = match fs::read(&manifest_path) {
            Ok(bytes) => {
                let sha256 = sha256_bytes(&bytes);
                let mut record = InputRecord::new("manifest", manifest_display.clone());
                record.sha256 = Some(sha256);
                record.bytes = Some(bytes.len() as u64);
                record.exists = Some(true);
                inputs.push(record);
                bytes
            }
            Err(error) => {
                let exists = !matches!(error.kind(), ErrorKind::NotFound);
                let mut record = InputRecord::new("manifest", manifest_display.clone());
                record.exists = Some(exists);
                inputs.push(record);
                let code = if exists {
                    "SOURCE_MANIFEST_READ_FAILED"
                } else {
                    "SOURCE_MANIFEST_MISSING"
                };
                errors.push(
                    Issue::error(
                        code,
                        format!("Could not read {}: {error}", manifest_display),
                    )
                    .with_path(manifest_display)
                    .with_details(json!({ "kind": format!("{:?}", error.kind()) })),
                );
                continue;
            }
        };

        let content = match std::str::from_utf8(&bytes) {
            Ok(content) => content,
            Err(error) => {
                errors.push(
                    Issue::error(
                        "SOURCE_MANIFEST_INVALID_UTF8",
                        format!("{manifest_display} is not valid UTF-8: {error}"),
                    )
                    .with_path(manifest_display),
                );
                continue;
            }
        };

        let parsed = sums::parse(content, &manifest_display);
        for issue in parsed.issues {
            if issue.severity == Severity::Error {
                errors.push(issue);
            } else {
                warnings.push(issue);
            }
        }

        counts.entries += parsed.entries.len();
        for entry in parsed.entries {
            let relative = match safe_relative(Path::new(&entry.path)) {
                Ok(path) => path,
                Err(reason) => {
                    errors.push(
                        Issue::error(
                            "SOURCE_PATH_UNSAFE",
                            format!(
                                "Refusing to verify unsafe path {} from {}.",
                                entry.path, manifest_display
                            ),
                        )
                        .with_path(entry.path)
                        .with_details(json!({
                            "line": entry.line,
                            "reason": reason,
                            "manifest": manifest_display
                        })),
                    );
                    continue;
                }
            };

            let target = root.join(spec.base).join(&relative);
            let display_path = target
                .strip_prefix(root)
                .map(|path| path.display().to_string().replace('\\', "/"))
                .unwrap_or_else(|_| target.display().to_string());

            match hash_file(&target) {
                Ok((actual_sha256, bytes)) => {
                    let mut record = InputRecord::new(spec.role, display_path.clone());
                    record.sha256 = Some(actual_sha256.clone());
                    record.bytes = Some(bytes);
                    record.exists = Some(true);
                    inputs.push(record);

                    if actual_sha256 == entry.expected_sha256 {
                        counts.verified += 1;
                    } else {
                        counts.mismatched += 1;
                        errors.push(
                            Issue::error(
                                "SOURCE_HASH_MISMATCH",
                                format!(
                                    "SHA-256 mismatch for {display_path} (manifest line {}).",
                                    entry.line
                                ),
                            )
                            .with_path(display_path)
                            .with_details(json!({
                                "line": entry.line,
                                "expectedSha256": entry.expected_sha256,
                                "actualSha256": actual_sha256,
                                "manifest": manifest_display
                            })),
                        );
                    }
                }
                Err(error) => {
                    let exists = !matches!(error.kind(), ErrorKind::NotFound);
                    let mut record = InputRecord::new(spec.role, display_path.clone());
                    record.exists = Some(exists);
                    inputs.push(record);

                    if exists {
                        errors.push(
                            Issue::error(
                                "SOURCE_FILE_READ_FAILED",
                                format!("Could not read {display_path}: {error}"),
                            )
                            .with_path(display_path)
                            .with_details(json!({
                                "line": entry.line,
                                "manifest": manifest_display,
                                "kind": format!("{:?}", error.kind())
                            })),
                        );
                    } else {
                        counts.missing += 1;
                        errors.push(
                            Issue::error(
                                "SOURCE_FILE_MISSING",
                                format!(
                                    "The file listed on line {} of {manifest_display} is missing: {display_path}",
                                    entry.line
                                ),
                            )
                            .with_path(display_path)
                            .with_details(json!({
                                "line": entry.line,
                                "manifest": manifest_display
                            })),
                        );
                    }
                }
            }
        }
    }

    finish(inputs, outputs, errors, warnings, counts)
}

#[derive(Debug, Default)]
struct Counts {
    manifests: usize,
    entries: usize,
    verified: usize,
    missing: usize,
    mismatched: usize,
}

fn finish(
    inputs: Vec<InputRecord>,
    outputs: Vec<ArtifactRecord>,
    errors: Vec<Issue>,
    warnings: Vec<Issue>,
    counts: Counts,
) -> VerifyOutcome {
    let summary = json!({
        "manifests": counts.manifests,
        "entries": counts.entries,
        "verified": counts.verified,
        "missing": counts.missing,
        "mismatched": counts.mismatched,
        "errors": errors.len(),
        "warnings": warnings.len()
    });

    VerifyOutcome {
        inputs,
        outputs,
        summary,
        errors,
        warnings,
    }
}

fn safe_relative(path: &Path) -> Result<PathBuf, &'static str> {
    if path.as_os_str().is_empty() {
        return Err("empty paths are not allowed");
    }
    if path.is_absolute() {
        return Err("absolute paths are not allowed");
    }

    for component in path.components() {
        match component {
            Component::Normal(_) | Component::CurDir => {}
            Component::ParentDir => return Err("parent-directory components are not allowed"),
            Component::RootDir => return Err("root-directory components are not allowed"),
            Component::Prefix(_) => return Err("platform path prefixes are not allowed"),
        }
    }

    Ok(path.to_path_buf())
}

fn hash_file(path: &Path) -> std::io::Result<(String, u64)> {
    let mut file = fs::File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buffer = [0u8; 64 * 1024];
    let mut bytes = 0u64;

    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
        bytes += read as u64;
    }

    Ok((to_hex(&hasher.finalize()), bytes))
}

fn sha256_bytes(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    to_hex(&hasher.finalize())
}

fn to_hex(bytes: &[u8]) -> String {
    use std::fmt::Write as _;

    let mut output = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        write!(&mut output, "{byte:02x}").expect("writing to a String cannot fail");
    }
    output
}

#[cfg(test)]
mod tests {
    use super::{safe_relative, sha256_bytes, verify};
    use std::fs;
    use std::path::Path;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn rejects_unsafe_manifest_paths() {
        assert!(safe_relative(Path::new("data/source/ok.json")).is_ok());
        assert!(safe_relative(Path::new("../outside.json")).is_err());
        assert!(safe_relative(Path::new("/outside.json")).is_err());
        assert!(safe_relative(Path::new("")).is_err());
    }

    #[test]
    fn verifies_both_manifests_without_writes() {
        let suffix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system time must be after the Unix epoch")
            .as_nanos();
        let root = std::env::temp_dir().join(format!(
            "zeroera-source-verify-{}-{suffix}",
            std::process::id()
        ));
        fs::create_dir_all(root.join("data/source")).unwrap();
        fs::create_dir_all(root.join("data/secondary")).unwrap();

        fs::write(root.join("data/source/hello.txt"), b"hello\n").unwrap();
        let source_hash = sha256_bytes(b"hello\n");
        fs::write(
            root.join("data/source/SHA256SUMS"),
            format!("{source_hash}  data/source/hello.txt\n"),
        )
        .unwrap();

        fs::write(root.join("data/secondary/world.txt"), b"world\n").unwrap();
        let secondary_hash = sha256_bytes(b"world\n");
        fs::write(
            root.join("data/secondary/SHA256SUMS"),
            format!("{secondary_hash}  world.txt\n"),
        )
        .unwrap();

        let outcome = verify(&root);
        assert!(outcome.errors.is_empty(), "{:?}", outcome.errors);
        assert_eq!(outcome.summary["manifests"], 2);
        assert_eq!(outcome.summary["entries"], 2);
        assert_eq!(outcome.summary["verified"], 2);
        assert_eq!(outcome.summary["missing"], 0);
        assert_eq!(outcome.summary["mismatched"], 0);
        assert_eq!(outcome.inputs.len(), 4);

        fs::remove_dir_all(&root).unwrap();
    }
}
