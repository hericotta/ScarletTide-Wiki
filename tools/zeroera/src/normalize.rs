use crate::contract::{ArtifactRecord, InputRecord, Issue};
use crate::hashing::hash_bytes;
use crate::source_tables::{self, SOURCE_TABLES_DIR};
use serde::Serialize;
use serde_json::{Value, json};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub const MANIFEST_FILE: &str = "normalization-manifest.json";
pub const MANIFEST_FORMAT_VERSION: &str = "1.0.0";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NormalizedFile {
    pub name: String,
    pub file: String,
    pub records: usize,
    pub source_sha256: String,
    pub source_bytes: u64,
    pub sha256: String,
    pub bytes: u64,
}

#[derive(Debug, Clone)]
pub struct NormalizeOutcome {
    pub inputs: Vec<InputRecord>,
    pub outputs: Vec<ArtifactRecord>,
    pub summary: Value,
    pub errors: Vec<Issue>,
    pub warnings: Vec<Issue>,
}

struct PreparedFile {
    record: NormalizedFile,
    bytes: Vec<u8>,
}

/// Produces a canonical, lossless copy of every extracted source table.
///
/// This is intentionally narrower than the TypeScript domain normalizer: it
/// preserves complete row objects, row order, and all unknown fields, while
/// canonicalizing JSON formatting and object key order. Domain projections
/// such as characters, localization, story, and search remain TypeScript-owned.
///
/// With no output path the operation is a dry-run. With `--out`, it writes to
/// a new, non-existing directory and refuses to target source data, the
/// existing normalized directory, `.git`, or the repository root.
pub fn normalize_tables(root: &Path, out: Option<&Path>) -> NormalizeOutcome {
    let loaded = source_tables::load(root);
    let mut errors = loaded.errors;
    let warnings = Vec::new();
    let mut inputs = loaded.inputs;

    let mut prepared = Vec::new();
    for table in loaded.tables.values() {
        match serde_json::to_vec_pretty(&table.rows) {
            Ok(mut bytes) => {
                bytes.push(b'\n');
                let sha256 = hash_bytes(&bytes);
                let byte_len = bytes.len() as u64;
                prepared.push(PreparedFile {
                    record: NormalizedFile {
                        name: table.name.clone(),
                        file: table.file.clone(),
                        records: table.rows.len(),
                        source_sha256: table.sha256.clone(),
                        source_bytes: table.bytes,
                        sha256,
                        bytes: byte_len,
                    },
                    bytes,
                });
            }
            Err(error) => {
                errors.push(
                    Issue::error(
                        "NORMALIZE_SERIALIZE_FAILED",
                        format!("Could not serialize source table {}: {error}", table.name),
                    )
                    .with_path(table.display_path()),
                );
            }
        }
    }

    let files: Vec<NormalizedFile> = prepared.iter().map(|file| file.record.clone()).collect();
    let source_bytes = loaded.tables.values().map(|table| table.bytes).sum::<u64>();
    let normalized_bytes = files.iter().map(|file| file.bytes).sum::<u64>();
    let records = loaded
        .tables
        .values()
        .map(|table| table.rows.len())
        .sum::<usize>();

    let mut outputs = Vec::new();
    let mut written = false;
    let mut out_display = None;

    if errors.is_empty()
        && let Some(requested_out) = out
    {
        match prepare_output(root, requested_out) {
            Ok(out_path) => {
                out_display = Some(out_path.display().to_string());
                match write_staging(&out_path, &prepared, &files, source_bytes, normalized_bytes) {
                    Ok(manifest) => {
                        written = true;
                        for file in &files {
                            let mut artifact = ArtifactRecord::new(
                                "normalized-source-table",
                                out_path.join(&file.file).display().to_string(),
                            );
                            artifact.sha256 = Some(file.sha256.clone());
                            artifact.bytes = Some(file.bytes);
                            outputs.push(artifact);
                        }
                        let mut manifest_artifact = ArtifactRecord::new(
                            "normalization-manifest",
                            out_path.join(MANIFEST_FILE).display().to_string(),
                        );
                        manifest_artifact.sha256 = Some(hash_bytes(manifest.as_bytes()));
                        manifest_artifact.bytes = Some(manifest.len() as u64);
                        outputs.push(manifest_artifact);
                    }
                    Err(issue) => errors.push(*issue),
                }
            }
            Err(issue) => errors.push(*issue),
        }
    }

    inputs.sort_by(|left, right| left.path.cmp(&right.path));
    outputs.sort_by(|left, right| left.path.cmp(&right.path));

    let summary = json!({
        "mode": if out.is_some() { "write" } else { "dry-run" },
        "written": written,
        "sourceDirectory": SOURCE_TABLES_DIR,
        "out": out_display,
        "tables": files.len(),
        "records": records,
        "sourceBytes": source_bytes,
        "normalizedBytes": normalized_bytes,
        "files": files,
        "errors": errors.len(),
        "warnings": warnings.len()
    });

    NormalizeOutcome {
        inputs,
        outputs,
        summary,
        errors,
        warnings,
    }
}

fn prepare_output(root: &Path, requested_out: &Path) -> Result<PathBuf, Box<Issue>> {
    let display = requested_out.display().to_string();
    let root_abs = fs::canonicalize(root).unwrap_or_else(|_| absolute_path(root));
    let out_abs = if requested_out.exists() {
        fs::canonicalize(requested_out).map_err(|error| {
            Box::new(
                Issue::error(
                    "NORMALIZE_OUTPUT_RESOLVE_FAILED",
                    format!("Could not resolve {display}: {error}"),
                )
                .with_path(display.clone()),
            )
        })?
    } else {
        let parent = requested_out.parent().ok_or_else(|| {
            Box::new(
                Issue::error(
                    "NORMALIZE_OUTPUT_INVALID",
                    format!("{display} has no parent directory."),
                )
                .with_path(display.clone()),
            )
        })?;
        let file_name = requested_out.file_name().ok_or_else(|| {
            Box::new(
                Issue::error(
                    "NORMALIZE_OUTPUT_INVALID",
                    format!("{display} does not name a directory."),
                )
                .with_path(display.clone()),
            )
        })?;
        let parent_abs = fs::canonicalize(parent).map_err(|error| {
            Box::new(
                Issue::error(
                    "NORMALIZE_OUTPUT_PARENT_MISSING",
                    format!("The parent directory for {display} is not accessible: {error}"),
                )
                .with_path(parent.display().to_string()),
            )
        })?;
        parent_abs.join(file_name)
    };

    if out_abs == root_abs {
        return Err(Box::new(
            Issue::error(
                "NORMALIZE_OUTPUT_PROTECTED",
                "Refusing to use the repository root as the normalization output directory.",
            )
            .with_path(out_abs.display().to_string()),
        ));
    }
    for protected in ["data/source", "data/normalized", ".git"] {
        let protected_path = root_abs.join(protected);
        if out_abs == protected_path || out_abs.starts_with(&protected_path) {
            return Err(Box::new(
                Issue::error(
                    "NORMALIZE_OUTPUT_PROTECTED",
                    format!(
                        "Refusing to write normalization output inside the protected path {}.",
                        protected_path.display()
                    ),
                )
                .with_path(out_abs.display().to_string()),
            ));
        }
    }
    if out_abs.exists() {
        return Err(Box::new(
            Issue::error(
                "NORMALIZE_OUTPUT_EXISTS",
                format!(
                    "The normalization output already exists: {}. Choose a new path.",
                    out_abs.display()
                ),
            )
            .with_path(out_abs.display().to_string()),
        ));
    }
    if !out_abs.parent().is_some_and(Path::is_dir) {
        return Err(Box::new(
            Issue::error(
                "NORMALIZE_OUTPUT_PARENT_MISSING",
                "The normalization output parent directory must exist.",
            )
            .with_path(out_abs.display().to_string()),
        ));
    }

    Ok(out_abs)
}

fn write_staging(
    out_path: &Path,
    prepared: &[PreparedFile],
    files: &[NormalizedFile],
    source_bytes: u64,
    normalized_bytes: u64,
) -> Result<String, Box<Issue>> {
    let parent = out_path.parent().ok_or_else(|| {
        Box::new(Issue::error(
            "NORMALIZE_OUTPUT_INVALID",
            "Output has no parent.",
        ))
    })?;
    let suffix = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or_default();
    let staging = parent.join(format!(
        ".zeroera-normalize-{}-{suffix}",
        std::process::id()
    ));

    if let Err(error) = fs::create_dir(&staging) {
        return Err(Box::new(
            Issue::error(
                "NORMALIZE_STAGING_CREATE_FAILED",
                format!(
                    "Could not create staging directory {}: {error}",
                    staging.display()
                ),
            )
            .with_path(staging.display().to_string()),
        ));
    }

    let result = (|| -> Result<String, Box<Issue>> {
        for item in prepared {
            let path = staging.join(&item.record.file);
            fs::write(&path, &item.bytes).map_err(|error| {
                Box::new(
                    Issue::error(
                        "NORMALIZE_WRITE_FAILED",
                        format!("Could not write {}: {error}", path.display()),
                    )
                    .with_path(path.display().to_string()),
                )
            })?;
        }

        let manifest = json!({
            "formatVersion": MANIFEST_FORMAT_VERSION,
            "generatedBy": "zeroera normalize tables",
            "sourceDirectory": SOURCE_TABLES_DIR,
            "tables": files.len(),
            "records": files.iter().map(|file| file.records).sum::<usize>(),
            "sourceBytes": source_bytes,
            "normalizedBytes": normalized_bytes,
            "files": files
        });
        let mut manifest = serde_json::to_string_pretty(&manifest).map_err(|error| {
            Box::new(Issue::error(
                "NORMALIZE_MANIFEST_SERIALIZE_FAILED",
                format!("Could not serialize the normalization manifest: {error}"),
            ))
        })?;
        manifest.push('\n');
        let manifest_path = staging.join(MANIFEST_FILE);
        fs::write(&manifest_path, manifest.as_bytes()).map_err(|error| {
            Box::new(
                Issue::error(
                    "NORMALIZE_WRITE_FAILED",
                    format!("Could not write {}: {error}", manifest_path.display()),
                )
                .with_path(manifest_path.display().to_string()),
            )
        })?;

        fs::rename(&staging, out_path).map_err(|error| {
            Box::new(
                Issue::error(
                    "NORMALIZE_FINALIZE_FAILED",
                    format!(
                        "Could not move the staging directory into {}: {error}",
                        out_path.display()
                    ),
                )
                .with_path(out_path.display().to_string()),
            )
        })?;
        Ok(manifest)
    })();

    if result.is_err() {
        let _ = fs::remove_dir_all(&staging);
    }
    result
}

fn absolute_path(path: &Path) -> PathBuf {
    std::path::absolute(path).unwrap_or_else(|_| path.to_path_buf())
}

#[cfg(test)]
mod tests {
    use super::{MANIFEST_FILE, normalize_tables};
    use crate::source_tables::SOURCE_TABLES_DIR;
    use serde_json::Value;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn fixture_root() -> std::path::PathBuf {
        let suffix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system time must be after the Unix epoch")
            .as_nanos();
        std::env::temp_dir().join(format!("zeroera-normalize-{}-{suffix}", std::process::id()))
    }

    fn setup() -> std::path::PathBuf {
        let root = fixture_root();
        let tables = root.join(SOURCE_TABLES_DIR);
        fs::create_dir_all(&tables).unwrap();
        fs::write(
            tables.join("Alpha.json"),
            br#"[{"ID":1,"Unknown":{"Nested":true},"Name":"one"},{"ID":2,"Name":null}]"#,
        )
        .unwrap();
        fs::write(tables.join("Empty.json"), b"[]").unwrap();
        root
    }

    fn read(path: &std::path::Path) -> Value {
        serde_json::from_slice(&fs::read(path).unwrap()).unwrap()
    }

    #[test]
    fn dry_run_plans_without_writing() {
        let root = setup();
        let before = directory_snapshot(&root);
        let outcome = normalize_tables(&root, None);
        let after = directory_snapshot(&root);

        assert_eq!(before, after, "dry-run must not write");
        assert!(outcome.errors.is_empty(), "{:?}", outcome.errors);
        assert_eq!(outcome.summary["mode"], "dry-run");
        assert_eq!(outcome.summary["written"], false);
        assert_eq!(outcome.summary["out"], Value::Null);
        assert_eq!(outcome.summary["tables"], 2);
        assert_eq!(outcome.summary["records"], 2);
        assert!(outcome.outputs.is_empty());
        assert_eq!(outcome.summary["files"][0]["name"], "Alpha");
        assert_eq!(outcome.summary["files"][0]["records"], 2);
        assert_eq!(
            outcome.summary["files"][0]["sourceSha256"]
                .as_str()
                .unwrap()
                .len(),
            64
        );

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn writes_a_lossless_staging_copy_and_manifest() {
        let root = setup();
        let out = root.join("staging-normalized");
        let source_before = fs::read(root.join(SOURCE_TABLES_DIR).join("Alpha.json")).unwrap();

        let outcome = normalize_tables(&root, Some(&out));
        assert!(outcome.errors.is_empty(), "{:?}", outcome.errors);
        assert_eq!(outcome.summary["mode"], "write");
        assert_eq!(outcome.summary["written"], true);
        assert_eq!(outcome.summary["tables"], 2);
        assert_eq!(outcome.summary["records"], 2);
        assert_eq!(outcome.outputs.len(), 3);

        let alpha = read(&out.join("Alpha.json"));
        assert_eq!(alpha[0]["ID"], 1);
        assert_eq!(alpha[0]["Unknown"]["Nested"], true);
        assert_eq!(alpha[1]["Name"], Value::Null);
        assert_eq!(read(&out.join("Empty.json")), serde_json::json!([]));
        assert_eq!(
            fs::read(root.join(SOURCE_TABLES_DIR).join("Alpha.json")).unwrap(),
            source_before,
            "source bytes must remain unchanged"
        );

        let manifest = read(&out.join(MANIFEST_FILE));
        assert_eq!(manifest["formatVersion"], "1.0.0");
        assert_eq!(manifest["tables"], 2);
        assert_eq!(manifest["records"], 2);
        assert_eq!(manifest["files"][0]["name"], "Alpha");

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn refuses_existing_and_protected_output_directories() {
        let root = setup();
        let existing = root.join("existing");
        fs::create_dir(&existing).unwrap();
        let outcome = normalize_tables(&root, Some(&existing));
        assert!(
            outcome
                .errors
                .iter()
                .any(|error| error.code == "NORMALIZE_OUTPUT_EXISTS")
        );
        assert_eq!(outcome.summary["written"], false);

        let normalized = root.join("data/normalized/staging");
        fs::create_dir_all(&normalized).unwrap();
        let outcome = normalize_tables(&root, Some(&normalized));
        assert!(
            outcome
                .errors
                .iter()
                .any(|error| error.code == "NORMALIZE_OUTPUT_PROTECTED")
        );
        assert_eq!(outcome.summary["written"], false);

        fs::remove_dir_all(root).unwrap();
    }

    fn directory_snapshot(root: &std::path::Path) -> Vec<(String, Vec<u8>)> {
        let mut entries = Vec::new();
        collect_files(root, root, &mut entries);
        entries.sort_by(|left, right| left.0.cmp(&right.0));
        entries
    }

    fn collect_files(
        root: &std::path::Path,
        directory: &std::path::Path,
        output: &mut Vec<(String, Vec<u8>)>,
    ) {
        for entry in fs::read_dir(directory).unwrap() {
            let entry = entry.unwrap();
            let path = entry.path();
            if entry.file_type().unwrap().is_dir() {
                collect_files(root, &path, output);
            } else {
                let relative = path
                    .strip_prefix(root)
                    .unwrap()
                    .display()
                    .to_string()
                    .replace('\\', "/");
                output.push((relative, fs::read(&path).unwrap()));
            }
        }
    }
}
