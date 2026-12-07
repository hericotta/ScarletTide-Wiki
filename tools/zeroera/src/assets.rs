use crate::contract::{ArtifactRecord, InputRecord, Issue};
use crate::hashing::hash_bytes;
use serde::Serialize;
use serde_json::{Value, json};
use std::collections::{BTreeSet, HashSet};
use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};
use std::sync::OnceLock;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetRecord {
    pub path: String,
    pub public_path: String,
    pub file: String,
    pub sha256: String,
    pub bytes: u64,
    pub mime_type: String,
    pub format: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub frames: u32,
    pub duration_ms: Option<u64>,
    pub loop_count: Option<u32>,
    pub alpha: Option<bool>,
    pub animated: bool,
    pub status: String,
    pub problems: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct AssetsOutcome {
    pub inputs: Vec<InputRecord>,
    pub outputs: Vec<ArtifactRecord>,
    pub summary: Value,
    pub errors: Vec<Issue>,
    pub warnings: Vec<Issue>,
}

struct Metadata {
    format: String,
    width: Option<u32>,
    height: Option<u32>,
    frames: u32,
    duration_ms: Option<u64>,
    loop_count: Option<u32>,
    alpha: Option<bool>,
    animated: bool,
    problems: Vec<String>,
}

impl Metadata {
    fn binary() -> Self {
        Self {
            format: "Binary".to_string(),
            width: None,
            height: None,
            frames: 0,
            duration_ms: None,
            loop_count: None,
            alpha: None,
            animated: false,
            problems: Vec::new(),
        }
    }

    fn invalid(format: &str, message: String) -> Self {
        Self {
            format: format.to_string(),
            width: None,
            height: None,
            frames: 0,
            duration_ms: None,
            loop_count: None,
            alpha: None,
            animated: false,
            problems: vec![message],
        }
    }
}

#[derive(Default)]
struct ManifestSummary {
    entries: usize,
    missing_paths: usize,
    hash_mismatches: usize,
    unlisted_assets: usize,
    total_mismatches: usize,
    source_checked: usize,
    source_hash_mismatches: usize,
    source_missing: usize,
    source_unlisted_files: usize,
}

/// Inventories static assets, validates image container metadata, and checks an
/// optional asset manifest. This operation is strictly read-only.
pub fn inventory(root: &Path, source: Option<&Path>, manifest: Option<&Path>) -> AssetsOutcome {
    let mut inputs = Vec::new();
    let outputs = Vec::new();
    let mut errors = Vec::new();
    let mut warnings = Vec::new();
    let source_path = source.map(|path| resolve_under_root(root, path));
    let manifest_path = manifest.map(|path| resolve_under_root(root, path));

    if !root.is_dir() {
        errors.push(
            Issue::error(
                "ASSET_ROOT_NOT_FOUND",
                format!(
                    "The repository root does not exist or is not a directory: {}",
                    root.display()
                ),
            )
            .with_path(root.display().to_string()),
        );
        return finish(
            inputs,
            outputs,
            empty_summary(source, manifest, errors.len(), warnings.len()),
            errors,
            warnings,
        );
    }

    let static_dir = root.join("static");
    if !static_dir.is_dir() {
        errors.push(
            Issue::error(
                "ASSET_DIRECTORY_MISSING",
                format!(
                    "The static asset directory does not exist: {}",
                    static_dir.display()
                ),
            )
            .with_path("static"),
        );
        return finish(
            inputs,
            outputs,
            empty_summary(source, manifest, errors.len(), warnings.len()),
            errors,
            warnings,
        );
    }

    let files = match walk_files(&static_dir) {
        Ok(files) => files,
        Err(error) => {
            errors.push(
                Issue::error(
                    "ASSET_DIRECTORY_READ_FAILED",
                    format!("Could not read static assets: {error}"),
                )
                .with_path("static"),
            );
            return finish(
                inputs,
                outputs,
                empty_summary(source, manifest, errors.len(), warnings.len()),
                errors,
                warnings,
            );
        }
    };

    let mut assets = Vec::new();
    for path in files {
        let relative = match path.strip_prefix(root) {
            Ok(relative) => relative,
            Err(_) => continue,
        };
        let display_path = display_path(relative);
        let bytes = match fs::read(&path) {
            Ok(bytes) => bytes,
            Err(error) => {
                let mut record = InputRecord::new("static-asset", display_path.clone());
                record.exists = Some(!matches!(error.kind(), io::ErrorKind::NotFound));
                inputs.push(record);
                errors.push(
                    Issue::error(
                        "ASSET_READ_FAILED",
                        format!("Could not read {display_path}: {error}"),
                    )
                    .with_path(display_path),
                );
                continue;
            }
        };
        let sha256 = hash_bytes(&bytes);
        let mut input = InputRecord::new("static-asset", display_path.clone());
        input.sha256 = Some(sha256.clone());
        input.bytes = Some(bytes.len() as u64);
        input.exists = Some(true);
        inputs.push(input);

        let extension = path
            .extension()
            .map(|extension| extension.to_string_lossy().to_ascii_lowercase())
            .unwrap_or_default();
        let (metadata, status) = if bytes.is_empty() {
            (
                Metadata::invalid(&extension.to_ascii_uppercase(), "empty file".to_string()),
                "error",
            )
        } else {
            match inspect(&extension, &bytes) {
                Ok(metadata) => {
                    let status = if metadata.problems.is_empty() {
                        "ok"
                    } else {
                        "warning"
                    };
                    (metadata, status)
                }
                Err(message) => (
                    Metadata::invalid(&extension.to_ascii_uppercase(), message),
                    "error",
                ),
            }
        };

        let public_path = format!(
            "/{}",
            display_path
                .strip_prefix("static/")
                .unwrap_or(&display_path)
        );
        let asset = AssetRecord {
            path: display_path.clone(),
            public_path,
            file: path
                .file_name()
                .map(|name| name.to_string_lossy().to_string())
                .unwrap_or_default(),
            sha256,
            bytes: bytes.len() as u64,
            mime_type: mime_type(&extension).to_string(),
            format: metadata.format.clone(),
            width: metadata.width,
            height: metadata.height,
            frames: metadata.frames,
            duration_ms: metadata.duration_ms,
            loop_count: metadata.loop_count,
            alpha: metadata.alpha,
            animated: metadata.animated,
            status: status.to_string(),
            problems: metadata.problems.clone(),
        };

        if status == "error" {
            errors.push(
                Issue::error(
                    "ASSET_METADATA_INVALID",
                    format!("{display_path}: {}", asset.problems.join("; ")),
                )
                .with_path(display_path)
                .with_details(json!({ "problems": asset.problems })),
            );
        } else if status == "warning" {
            warnings.push(
                Issue::warning(
                    "ASSET_METADATA_WARNING",
                    format!("{display_path}: {}", asset.problems.join("; ")),
                )
                .with_path(display_path)
                .with_details(json!({ "problems": asset.problems })),
            );
        }
        assets.push(asset);
    }

    let mut manifest_summary = ManifestSummary::default();
    if let Some(manifest_path) = manifest_path.as_deref() {
        match validate_manifest(
            source_path.as_deref(),
            manifest_path,
            &assets,
            &mut inputs,
            &mut errors,
            &mut warnings,
        ) {
            Ok(summary) => manifest_summary = summary,
            Err(error) => errors.push(*error),
        }
    }

    let animations = assets.iter().filter(|asset| asset.animated).count();
    let images = assets
        .iter()
        .filter(|asset| asset.mime_type.starts_with("image/"))
        .count();
    let vectors = assets.iter().filter(|asset| asset.format == "SVG").count();
    let infinite_animations = assets
        .iter()
        .filter(|asset| asset.animated && asset.loop_count == Some(0))
        .count();
    let total_frames = assets.iter().map(|asset| asset.frames).sum::<u32>();
    let invalid = assets
        .iter()
        .filter(|asset| asset.status == "error")
        .count();
    let total_bytes = assets.iter().map(|asset| asset.bytes).sum::<u64>();

    let summary = json!({
        "assetDirectory": "static",
        "manifest": manifest.map(|path| path.display().to_string()),
        "source": source.map(|path| path.display().to_string()),
        "files": assets.len(),
        "bytes": total_bytes,
        "images": images,
        "animations": animations,
        "vectors": vectors,
        "infiniteAnimations": infinite_animations,
        "totalFrames": total_frames,
        "invalid": invalid,
        "manifestEntries": manifest_summary.entries,
        "manifestMissingPaths": manifest_summary.missing_paths,
        "manifestHashMismatches": manifest_summary.hash_mismatches,
        "manifestUnlistedAssets": manifest_summary.unlisted_assets,
        "manifestTotalMismatches": manifest_summary.total_mismatches,
        "sourceChecked": manifest_summary.source_checked,
        "sourceHashMismatches": manifest_summary.source_hash_mismatches,
        "sourceMissing": manifest_summary.source_missing,
        "sourceUnlistedFiles": manifest_summary.source_unlisted_files,
        "assets": assets,
        "errors": errors.len(),
        "warnings": warnings.len()
    });

    finish(inputs, outputs, summary, errors, warnings)
}

fn validate_manifest(
    source: Option<&Path>,
    manifest_path: &Path,
    assets: &[AssetRecord],
    inputs: &mut Vec<InputRecord>,
    errors: &mut Vec<Issue>,
    warnings: &mut Vec<Issue>,
) -> Result<ManifestSummary, Box<Issue>> {
    let manifest_display = manifest_path.display().to_string();
    let bytes = fs::read(manifest_path).map_err(|error| {
        Box::new(
            Issue::error(
                "ASSET_MANIFEST_READ_FAILED",
                format!("Could not read {manifest_display}: {error}"),
            )
            .with_path(manifest_display.clone()),
        )
    })?;
    let mut input = InputRecord::new("asset-manifest", manifest_display.clone());
    input.sha256 = Some(hash_bytes(&bytes));
    input.bytes = Some(bytes.len() as u64);
    input.exists = Some(true);
    inputs.push(input);

    let value: Value = serde_json::from_slice(&bytes).map_err(|error| {
        Box::new(
            Issue::error(
                "ASSET_MANIFEST_INVALID_JSON",
                format!("Invalid JSON in {manifest_display}: {error}"),
            )
            .with_path(manifest_display.clone()),
        )
    })?;
    let entries = value
        .get("assets")
        .and_then(Value::as_array)
        .ok_or_else(|| {
            Box::new(
                Issue::error(
                    "ASSET_MANIFEST_INVALID",
                    format!("{manifest_display} must contain an assets array."),
                )
                .with_path(manifest_display.clone()),
            )
        })?;

    let by_public_path: std::collections::HashMap<&str, &AssetRecord> = assets
        .iter()
        .map(|asset| (asset.public_path.as_str(), asset))
        .collect();
    let mut seen = HashSet::new();
    let mut summary = ManifestSummary {
        entries: entries.len(),
        ..ManifestSummary::default()
    };
    let mut source_paths = BTreeSet::new();

    if let Some(total) = value.get("total").and_then(Value::as_u64)
        && total as usize != entries.len()
    {
        summary.total_mismatches += 1;
        errors.push(
            Issue::error(
                "ASSET_MANIFEST_TOTAL_MISMATCH",
                format!(
                    "{manifest_display}: total is {total}, but the assets array has {} entries.",
                    entries.len()
                ),
            )
            .with_path(manifest_display.clone())
            .with_details(json!({ "declared": total, "actual": entries.len() })),
        );
    }

    for (index, entry) in entries.iter().enumerate() {
        let entry_path = format!("{manifest_display}#/assets/{index}");
        let Some(normalized_path) = entry.get("normalized_path").and_then(Value::as_str) else {
            errors.push(
                Issue::error(
                    "ASSET_MANIFEST_ENTRY_INVALID",
                    format!("{entry_path} has no normalized_path string."),
                )
                .with_path(entry_path),
            );
            continue;
        };
        if !seen.insert(normalized_path.to_string()) {
            errors.push(
                Issue::error(
                    "ASSET_MANIFEST_DUPLICATE_PATH",
                    format!("{manifest_display} lists {normalized_path} more than once."),
                )
                .with_path(entry_path.clone())
                .with_details(json!({ "normalizedPath": normalized_path })),
            );
        }

        let asset = by_public_path.get(normalized_path);
        let Some(asset) = asset else {
            summary.missing_paths += 1;
            errors.push(
                Issue::error(
                    "ASSET_MANIFEST_PATH_MISSING",
                    format!("{normalized_path} from {manifest_display} does not exist."),
                )
                .with_path(entry_path.clone())
                .with_details(json!({ "normalizedPath": normalized_path })),
            );
            continue;
        };

        let expected_sha = entry.get("sha256").and_then(Value::as_str);
        let expected_bytes = entry.get("bytes").and_then(Value::as_u64);
        if expected_sha != Some(asset.sha256.as_str()) || expected_bytes != Some(asset.bytes) {
            summary.hash_mismatches += 1;
            errors.push(
                Issue::error(
                    "ASSET_MANIFEST_HASH_MISMATCH",
                    format!("{normalized_path} does not match its manifest hash or byte size."),
                )
                .with_path(entry_path.clone())
                .with_details(json!({
                    "normalizedPath": normalized_path,
                    "expectedSha256": expected_sha,
                    "actualSha256": asset.sha256,
                    "expectedBytes": expected_bytes,
                    "actualBytes": asset.bytes
                })),
            );
        }

        if let Some(source_dir) = source {
            let Some(relative) = entry.get("original_relative_path").and_then(Value::as_str) else {
                errors.push(
                    Issue::error(
                        "ASSET_MANIFEST_ENTRY_INVALID",
                        format!("{entry_path} has no original_relative_path string."),
                    )
                    .with_path(entry_path.clone()),
                );
                continue;
            };
            let Some(source_path) = safe_join(source_dir, relative) else {
                errors.push(
                    Issue::error(
                        "ASSET_SOURCE_PATH_UNSAFE",
                        format!("Unsafe source path in {entry_path}: {relative}"),
                    )
                    .with_path(entry_path.clone())
                    .with_details(json!({ "originalRelativePath": relative })),
                );
                continue;
            };
            match fs::read(&source_path) {
                Ok(source_bytes) => {
                    summary.source_checked += 1;
                    source_paths.insert(display_path(Path::new(relative)));
                    let source_sha = hash_bytes(&source_bytes);
                    let mut source_input =
                        InputRecord::new("source-asset", source_path.display().to_string());
                    source_input.sha256 = Some(source_sha.clone());
                    source_input.bytes = Some(source_bytes.len() as u64);
                    source_input.exists = Some(true);
                    inputs.push(source_input);

                    let expected_source_sha = entry.get("source_sha256").and_then(Value::as_str);
                    let expected_source_bytes = entry.get("source_bytes").and_then(Value::as_u64);
                    if expected_source_sha != Some(source_sha.as_str())
                        || expected_source_bytes != Some(source_bytes.len() as u64)
                    {
                        summary.source_hash_mismatches += 1;
                        errors.push(
                            Issue::error(
                                "ASSET_SOURCE_HASH_MISMATCH",
                                format!(
                                    "Source asset {relative} does not match its manifest hash or byte size."
                                ),
                            )
                            .with_path(entry_path.clone())
                            .with_details(json!({
                                "originalRelativePath": relative,
                                "expectedSha256": expected_source_sha,
                                "actualSha256": source_sha,
                                "expectedBytes": expected_source_bytes,
                                "actualBytes": source_bytes.len()
                            })),
                        );
                    }
                }
                Err(error) => {
                    summary.source_missing += 1;
                    errors.push(
                        Issue::error(
                            "ASSET_SOURCE_MISSING",
                            format!("Could not read source asset {relative}: {error}"),
                        )
                        .with_path(entry_path.clone())
                        .with_details(json!({ "originalRelativePath": relative })),
                    );
                }
            }
        }
    }

    for asset in assets {
        if !seen.contains(&asset.public_path) {
            summary.unlisted_assets += 1;
            warnings.push(
                Issue::warning(
                    "ASSET_UNMANIFESTED",
                    format!(
                        "{} is present in static assets but absent from {manifest_display}.",
                        asset.public_path
                    ),
                )
                .with_path(asset.path.clone())
                .with_details(json!({ "publicPath": asset.public_path })),
            );
        }
    }

    if let Some(source_dir) = source {
        let source_files = walk_files(source_dir).map_err(|error| {
            Box::new(
                Issue::error(
                    "ASSET_SOURCE_READ_FAILED",
                    format!("Could not read source assets: {error}"),
                )
                .with_path(source_dir.display().to_string()),
            )
        })?;
        let mut unlisted = Vec::new();
        for path in source_files {
            let Ok(relative) = path.strip_prefix(source_dir) else {
                continue;
            };
            let relative = display_path(relative);
            if !source_paths.contains(&relative) {
                unlisted.push(relative);
            }
        }
        summary.source_unlisted_files = unlisted.len();
        if !unlisted.is_empty() {
            warnings.push(
                Issue::warning(
                    "ASSET_SOURCE_UNLISTED",
                    format!(
                        "{} source file(s) are not referenced by the asset manifest.",
                        unlisted.len()
                    ),
                )
                .with_path(source_dir.display().to_string())
                .with_details(json!({
                    "count": unlisted.len(),
                    "examples": unlisted.iter().take(20).collect::<Vec<_>>()
                })),
            );
        }
    }

    Ok(summary)
}

fn inspect(extension: &str, bytes: &[u8]) -> Result<Metadata, String> {
    match extension {
        "png" => parse_png(bytes),
        "webp" => parse_webp(bytes),
        "svg" => parse_svg(bytes),
        _ => Ok(Metadata::binary()),
    }
}

fn parse_png(bytes: &[u8]) -> Result<Metadata, String> {
    const SIGNATURE: [u8; 8] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if bytes.len() < SIGNATURE.len() || bytes[..8] != SIGNATURE {
        return Err("invalid PNG signature".to_string());
    }

    let mut offset = 8usize;
    let mut width = 0u32;
    let mut height = 0u32;
    let mut color_type = None;
    let mut has_transparency = false;
    let mut frames = 1u32;
    let mut loop_count = None;
    let mut animation_duration = 0u64;
    let mut frame_control_count = 0u32;
    let mut saw_iend = false;
    let mut problems = Vec::new();

    while offset + 12 <= bytes.len() {
        let length = read_u32_be(bytes, offset).unwrap_or(0) as usize;
        let chunk_type = &bytes[offset + 4..offset + 8];
        let data_start = offset + 8;
        let Some(data_end) = data_start.checked_add(length) else {
            return Err("PNG chunk length overflow".to_string());
        };
        if data_end + 4 > bytes.len() {
            return Err(format!(
                "truncated {} chunk",
                String::from_utf8_lossy(chunk_type)
            ));
        }
        let expected_crc = read_u32_be(bytes, data_end).unwrap_or(0);
        let actual_crc = crc32(&bytes[offset + 4..data_end]);
        if expected_crc != actual_crc {
            return Err(format!(
                "CRC mismatch in {} chunk",
                String::from_utf8_lossy(chunk_type)
            ));
        }
        let data = &bytes[data_start..data_end];

        match chunk_type {
            b"IHDR" if data.len() >= 13 => {
                width = read_u32_be(data, 0).unwrap_or(0);
                height = read_u32_be(data, 4).unwrap_or(0);
                color_type = data.get(9).copied();
            }
            b"acTL" if data.len() >= 8 => {
                frames = read_u32_be(data, 0).unwrap_or(1);
                loop_count = read_u32_be(data, 4);
            }
            b"fcTL" if data.len() >= 24 => {
                frame_control_count += 1;
                let numerator = read_u16_be(data, 20).unwrap_or(0) as u64;
                let denominator = read_u16_be(data, 22).unwrap_or(0) as u64;
                let denominator = if denominator == 0 { 100 } else { denominator };
                animation_duration += numerator.saturating_mul(1000) / denominator;
            }
            b"tRNS" => has_transparency = true,
            b"IEND" => {
                saw_iend = true;
                offset = data_end + 4;
                break;
            }
            _ => {}
        }

        offset = data_end + 4;
    }

    if !saw_iend {
        return Err("missing IEND (truncated PNG)".to_string());
    }
    if width == 0 || height == 0 {
        return Err("missing IHDR dimensions".to_string());
    }
    if offset < bytes.len() {
        problems.push(format!(
            "{} trailing byte(s) after IEND",
            bytes.len() - offset
        ));
    }
    if frames > 1 && frame_control_count != frames {
        problems.push(format!(
            "acTL declares {frames} frame(s), but {frame_control_count} fcTL chunk(s) were found"
        ));
    }

    let alpha = matches!(color_type, Some(4 | 6)) || has_transparency;
    let animated = frames > 1;
    Ok(Metadata {
        format: if animated { "APNG" } else { "PNG" }.to_string(),
        width: Some(width),
        height: Some(height),
        frames,
        duration_ms: if animated {
            Some(animation_duration)
        } else {
            None
        },
        loop_count: if animated { loop_count } else { None },
        alpha: Some(alpha),
        animated,
        problems,
    })
}

fn parse_webp(bytes: &[u8]) -> Result<Metadata, String> {
    if bytes.len() < 12 || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WEBP" {
        return Err("invalid WebP RIFF header".to_string());
    }
    let declared = read_u32_le(bytes, 4).unwrap_or(0) as usize;
    let expected = declared.saturating_add(8);
    let mut problems = Vec::new();
    if bytes.len() < expected {
        return Err(format!(
            "truncated RIFF payload ({} of {expected} bytes)",
            bytes.len()
        ));
    }
    if bytes.len() > expected {
        problems.push(format!(
            "RIFF size {expected} does not match file size {}",
            bytes.len()
        ));
    }

    let mut offset = 12usize;
    let mut width = 0u32;
    let mut height = 0u32;
    let mut animated = false;
    let mut alpha = None;
    let mut loop_count = None;
    let mut frames = 0u32;
    let mut duration_ms = 0u64;

    while offset + 8 <= bytes.len() {
        let fourcc = &bytes[offset..offset + 4];
        let length = read_u32_le(bytes, offset + 4).unwrap_or(0) as usize;
        let data_start = offset + 8;
        let Some(data_end) = data_start.checked_add(length) else {
            return Err("WebP chunk length overflow".to_string());
        };
        if data_end > bytes.len() {
            return Err(format!(
                "truncated {} chunk",
                String::from_utf8_lossy(fourcc)
            ));
        }
        let data = &bytes[data_start..data_end];

        match fourcc {
            b"VP8X" if data.len() >= 10 => {
                let flags = data[0];
                animated = flags & 0x02 != 0;
                alpha = Some(flags & 0x10 != 0);
                width = read_u24_le(data, 4).unwrap_or(0) + 1;
                height = read_u24_le(data, 7).unwrap_or(0) + 1;
            }
            b"ANIM" if data.len() >= 6 => {
                loop_count = read_u16_le(data, 4).map(u32::from);
            }
            b"ANMF" if data.len() >= 16 => {
                frames += 1;
                duration_ms += read_u24_le(data, 12).unwrap_or(0) as u64;
            }
            b"VP8 " if data.len() >= 10 && width == 0 => {
                width = (read_u16_le(data, 6).unwrap_or(0) & 0x3fff) as u32;
                height = (read_u16_le(data, 8).unwrap_or(0) & 0x3fff) as u32;
            }
            b"VP8L" if data.len() >= 5 && width == 0 => {
                let bits = read_u32_le(data, 1).unwrap_or(0);
                width = (bits & 0x3fff) + 1;
                height = ((bits >> 14) & 0x3fff) + 1;
            }
            _ => {}
        }

        offset = data_end + (length % 2);
    }

    if width == 0 || height == 0 {
        return Err("missing WebP canvas dimensions".to_string());
    }
    if animated && frames == 0 {
        return Err("animation flag set but no ANMF frames".to_string());
    }
    if animated && loop_count.is_none() {
        problems.push("animation is missing ANIM loop metadata".to_string());
    }

    Ok(Metadata {
        format: if animated { "Animated WebP" } else { "WebP" }.to_string(),
        width: Some(width),
        height: Some(height),
        frames: if animated { frames } else { 1 },
        duration_ms: if animated { Some(duration_ms) } else { None },
        loop_count,
        alpha,
        animated,
        problems,
    })
}

fn parse_svg(bytes: &[u8]) -> Result<Metadata, String> {
    let text = std::str::from_utf8(bytes).map_err(|error| format!("SVG is not UTF-8: {error}"))?;
    let start = text
        .find("<svg")
        .ok_or_else(|| "missing <svg> root element".to_string())?;
    let rest = &text[start..];
    let end = rest.find('>').map(|index| index + 1).unwrap_or(rest.len());
    let tag = &rest[..end];

    let mut width = svg_attribute(tag, "width").and_then(|value| parse_dimension(&value));
    let mut height = svg_attribute(tag, "height").and_then(|value| parse_dimension(&value));
    if width.is_none() || height.is_none() {
        if let Some(view_box) =
            svg_attribute(tag, "viewBox").or_else(|| svg_attribute(tag, "viewbox"))
        {
            let values: Vec<f64> = view_box
                .split(|character: char| character.is_whitespace() || character == ',')
                .filter_map(|value| value.parse::<f64>().ok())
                .collect();
            if values.len() == 4 {
                width = width.or_else(|| positive_dimension(values[2]));
                height = height.or_else(|| positive_dimension(values[3]));
            }
        }
    }

    Ok(Metadata {
        format: "SVG".to_string(),
        width,
        height,
        frames: 1,
        duration_ms: None,
        loop_count: None,
        alpha: None,
        animated: false,
        problems: Vec::new(),
    })
}

fn svg_attribute(tag: &str, name: &str) -> Option<String> {
    let mut search = 0usize;
    while let Some(position) = tag[search..].find(name) {
        let start = search + position;
        let before = tag[..start].chars().next_back();
        let after = tag[start + name.len()..].trim_start();
        if after.starts_with('=')
            && before.is_none_or(|character| character.is_whitespace() || character == '<')
        {
            let value = after[1..].trim_start();
            let quote = value.chars().next()?;
            if quote == '"' || quote == '\'' {
                let end = value[1..].find(quote)?;
                return Some(value[1..1 + end].to_string());
            }
            let end = value
                .find(|character: char| character.is_whitespace() || character == '>')
                .unwrap_or(value.len());
            return Some(value[..end].to_string());
        }
        search = start + name.len();
    }
    None
}

fn parse_dimension(value: &str) -> Option<u32> {
    let number: String = value
        .chars()
        .take_while(|character| character.is_ascii_digit() || *character == '.')
        .collect();
    number.parse::<f64>().ok().and_then(positive_dimension)
}

fn positive_dimension(value: f64) -> Option<u32> {
    if value.is_finite() && value > 0.0 {
        Some(value.round() as u32)
    } else {
        None
    }
}

fn mime_type(extension: &str) -> &'static str {
    match extension {
        "png" => "image/png",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "gif" => "image/gif",
        "jpg" | "jpeg" => "image/jpeg",
        "avif" => "image/avif",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "json" => "application/json",
        _ => "application/octet-stream",
    }
}

fn walk_files(directory: &Path) -> io::Result<Vec<PathBuf>> {
    let mut files = Vec::new();
    walk_files_into(directory, &mut files)?;
    files.sort();
    Ok(files)
}

fn walk_files_into(directory: &Path, files: &mut Vec<PathBuf>) -> io::Result<()> {
    for entry in fs::read_dir(directory)? {
        let entry = entry?;
        let path = entry.path();
        let file_type = entry.file_type()?;
        if file_type.is_dir() {
            walk_files_into(&path, files)?;
        } else if file_type.is_file() {
            files.push(path);
        }
    }
    Ok(())
}

fn resolve_under_root(root: &Path, path: &Path) -> PathBuf {
    if path.is_absolute() {
        path.to_path_buf()
    } else {
        root.join(path)
    }
}

fn safe_join(base: &Path, relative: &str) -> Option<PathBuf> {
    let relative = relative.replace('\\', "/");
    let mut path = base.to_path_buf();
    for component in Path::new(&relative).components() {
        match component {
            Component::Normal(part) => path.push(part),
            Component::CurDir => {}
            _ => return None,
        }
    }
    Some(path)
}

fn display_path(path: &Path) -> String {
    path.display().to_string().replace('\\', "/")
}

fn read_u16_le(bytes: &[u8], offset: usize) -> Option<u16> {
    let slice = bytes.get(offset..offset + 2)?;
    Some(u16::from_le_bytes([slice[0], slice[1]]))
}

fn read_u16_be(bytes: &[u8], offset: usize) -> Option<u16> {
    let slice = bytes.get(offset..offset + 2)?;
    Some(u16::from_be_bytes([slice[0], slice[1]]))
}

fn read_u24_le(bytes: &[u8], offset: usize) -> Option<u32> {
    let slice = bytes.get(offset..offset + 3)?;
    Some(u32::from(slice[0]) | (u32::from(slice[1]) << 8) | (u32::from(slice[2]) << 16))
}

fn read_u32_le(bytes: &[u8], offset: usize) -> Option<u32> {
    let slice = bytes.get(offset..offset + 4)?;
    Some(u32::from_le_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn read_u32_be(bytes: &[u8], offset: usize) -> Option<u32> {
    let slice = bytes.get(offset..offset + 4)?;
    Some(u32::from_be_bytes([slice[0], slice[1], slice[2], slice[3]]))
}

fn crc32(bytes: &[u8]) -> u32 {
    static TABLE: OnceLock<[u32; 256]> = OnceLock::new();
    let table = TABLE.get_or_init(|| {
        let mut table = [0u32; 256];
        for (index, slot) in table.iter_mut().enumerate() {
            let mut value = index as u32;
            for _ in 0..8 {
                value = if value & 1 != 0 {
                    0xedb8_8320 ^ (value >> 1)
                } else {
                    value >> 1
                };
            }
            *slot = value;
        }
        table
    });

    let mut crc = 0xffff_ffffu32;
    for byte in bytes {
        let index = ((crc ^ u32::from(*byte)) & 0xff) as usize;
        crc = table[index] ^ (crc >> 8);
    }
    crc ^ 0xffff_ffff
}

fn empty_summary(
    source: Option<&Path>,
    manifest: Option<&Path>,
    errors: usize,
    warnings: usize,
) -> Value {
    json!({
        "assetDirectory": "static",
        "manifest": manifest.map(|path| path.display().to_string()),
        "source": source.map(|path| path.display().to_string()),
        "files": 0,
        "bytes": 0,
        "images": 0,
        "animations": 0,
        "vectors": 0,
        "infiniteAnimations": 0,
        "totalFrames": 0,
        "invalid": 0,
        "manifestEntries": 0,
        "manifestMissingPaths": 0,
        "manifestHashMismatches": 0,
        "manifestUnlistedAssets": 0,
        "manifestTotalMismatches": 0,
        "sourceChecked": 0,
        "sourceHashMismatches": 0,
        "sourceMissing": 0,
        "sourceUnlistedFiles": 0,
        "assets": [],
        "errors": errors,
        "warnings": warnings
    })
}

fn finish(
    inputs: Vec<InputRecord>,
    outputs: Vec<ArtifactRecord>,
    summary: Value,
    errors: Vec<Issue>,
    warnings: Vec<Issue>,
) -> AssetsOutcome {
    AssetsOutcome {
        inputs,
        outputs,
        summary,
        errors,
        warnings,
    }
}

#[cfg(test)]
mod tests {
    use super::{crc32, inventory, parse_png, parse_svg, parse_webp};
    use crate::hashing::hash_bytes;
    use serde_json::json;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn fixture_root() -> std::path::PathBuf {
        let suffix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system time must be after the Unix epoch")
            .as_nanos();
        std::env::temp_dir().join(format!("zeroera-assets-{}-{suffix}", std::process::id()))
    }

    fn png_chunk(kind: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let mut bytes = Vec::new();
        bytes.extend((data.len() as u32).to_be_bytes());
        bytes.extend(kind);
        bytes.extend(data);
        let mut crc_input = Vec::from(*kind);
        crc_input.extend(data);
        bytes.extend(crc32(&crc_input).to_be_bytes());
        bytes
    }

    fn png_bytes(width: u32, height: u32) -> Vec<u8> {
        let mut bytes = vec![0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
        let mut ihdr = Vec::new();
        ihdr.extend(width.to_be_bytes());
        ihdr.extend(height.to_be_bytes());
        ihdr.extend([8, 6, 0, 0, 0]);
        bytes.extend(png_chunk(b"IHDR", &ihdr));
        bytes.extend(png_chunk(
            b"IDAT",
            &[0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01],
        ));
        bytes.extend(png_chunk(b"IEND", &[]));
        bytes
    }

    fn riff_chunk(kind: &[u8; 4], data: &[u8]) -> Vec<u8> {
        let mut bytes = Vec::new();
        bytes.extend(kind);
        bytes.extend((data.len() as u32).to_le_bytes());
        bytes.extend(data);
        if data.len() % 2 == 1 {
            bytes.push(0);
        }
        bytes
    }

    fn animated_webp() -> Vec<u8> {
        let width = 2u32;
        let height = 3u32;
        let mut chunks = Vec::new();
        let mut vp8x = vec![0x12, 0, 0, 0];
        vp8x.extend([(width - 1) as u8, 0, 0]);
        vp8x.extend([(height - 1) as u8, 0, 0]);
        chunks.extend(riff_chunk(b"VP8X", &vp8x));
        chunks.extend(riff_chunk(b"ANIM", &[0, 0, 0, 0, 0, 0]));
        let mut anmf = vec![0u8; 16];
        anmf[12] = 100;
        chunks.extend(riff_chunk(b"ANMF", &anmf));

        let mut bytes = Vec::new();
        bytes.extend(b"RIFF");
        bytes.extend(((chunks.len() + 4) as u32).to_le_bytes());
        bytes.extend(b"WEBP");
        bytes.extend(chunks);
        bytes
    }

    #[test]
    fn parses_png_webp_and_svg_metadata() {
        let png = png_bytes(4, 5);
        let metadata = parse_png(&png).unwrap();
        assert_eq!(metadata.format, "PNG");
        assert_eq!(metadata.width, Some(4));
        assert_eq!(metadata.height, Some(5));
        assert_eq!(metadata.frames, 1);
        assert_eq!(metadata.alpha, Some(true));

        let webp = animated_webp();
        let metadata = parse_webp(&webp).unwrap();
        assert_eq!(metadata.format, "Animated WebP");
        assert_eq!(metadata.width, Some(2));
        assert_eq!(metadata.height, Some(3));
        assert_eq!(metadata.frames, 1);
        assert_eq!(metadata.duration_ms, Some(100));
        assert_eq!(metadata.loop_count, Some(0));
        assert_eq!(metadata.alpha, Some(true));
        assert!(metadata.animated);

        let svg = br#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"></svg>"#;
        let metadata = parse_svg(svg).unwrap();
        assert_eq!(metadata.format, "SVG");
        assert_eq!(metadata.width, Some(64));
        assert_eq!(metadata.height, Some(32));
    }

    #[test]
    fn rejects_truncated_containers() {
        let png = png_bytes(1, 1);
        assert!(parse_png(&png[..png.len() - 3]).is_err());
        let webp = animated_webp();
        assert!(parse_webp(&webp[..webp.len() - 2]).is_err());
    }

    #[test]
    fn inventories_assets_and_validates_manifest_and_source_without_writes() {
        let root = fixture_root();
        let splash = root.join("static/assets/splash");
        fs::create_dir_all(&splash).unwrap();
        fs::create_dir_all(root.join("docs")).unwrap();
        fs::create_dir_all(root.join("source")).unwrap();
        let png = png_bytes(4, 5);
        fs::write(splash.join("test.png"), &png).unwrap();
        fs::write(
            root.join("static/favicon.svg"),
            br#"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"></svg>"#,
        )
        .unwrap();
        fs::write(root.join("source/test.png"), &png).unwrap();
        fs::write(root.join("source/extra.png"), &png).unwrap();

        let manifest = json!({
            "total": 1,
            "assets": [{
                "normalized_path": "/assets/splash/test.png",
                "sha256": hash_bytes(&png),
                "bytes": png.len(),
                "original_relative_path": "test.png",
                "source_sha256": hash_bytes(&png),
                "source_bytes": png.len()
            }]
        });
        fs::write(
            root.join("docs/asset-manifest.json"),
            serde_json::to_vec_pretty(&manifest).unwrap(),
        )
        .unwrap();

        let before = directory_snapshot(&root);
        let outcome = inventory(
            &root,
            Some(&root.join("source")),
            Some(&root.join("docs/asset-manifest.json")),
        );
        let after = directory_snapshot(&root);

        assert_eq!(before, after, "asset inventory must not write");
        assert!(outcome.errors.is_empty(), "{:?}", outcome.errors);
        assert_eq!(outcome.summary["files"], 2);
        assert_eq!(outcome.summary["images"], 2);
        assert_eq!(outcome.summary["animations"], 0);
        assert_eq!(outcome.summary["vectors"], 1);
        assert_eq!(outcome.summary["invalid"], 0);
        assert_eq!(outcome.summary["manifestEntries"], 1);
        assert_eq!(outcome.summary["manifestMissingPaths"], 0);
        assert_eq!(outcome.summary["manifestHashMismatches"], 0);
        assert_eq!(outcome.summary["manifestUnlistedAssets"], 1);
        assert_eq!(outcome.summary["sourceChecked"], 1);
        assert_eq!(outcome.summary["sourceHashMismatches"], 0);
        assert_eq!(outcome.summary["sourceUnlistedFiles"], 1);
        assert!(
            outcome
                .warnings
                .iter()
                .any(|warning| warning.code == "ASSET_UNMANIFESTED")
        );
        assert!(
            outcome
                .warnings
                .iter()
                .any(|warning| warning.code == "ASSET_SOURCE_UNLISTED")
        );

        let test_asset = outcome.summary["assets"]
            .as_array()
            .unwrap()
            .iter()
            .find(|asset| asset["publicPath"] == "/assets/splash/test.png")
            .unwrap();
        assert_eq!(test_asset["width"], 4);
        assert_eq!(test_asset["height"], 5);
        assert_eq!(test_asset["mimeType"], "image/png");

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
