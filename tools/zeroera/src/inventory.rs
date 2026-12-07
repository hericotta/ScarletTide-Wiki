use crate::contract::{ArtifactRecord, InputRecord, Issue};
use crate::hashing::hash_bytes;
use serde::Serialize;
use serde_json::{Value, json};
use std::collections::HashSet;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

pub const SOURCE_TABLES_DIR: &str = "data/source/game-tables/ScarletTide-ZeroEra-GameTables";
pub const NORMALIZED_DIR: &str = "data/normalized";

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TableIndexEntry {
    pub name: String,
    pub file: String,
    pub records: usize,
    pub fields: usize,
    pub field_names: Vec<String>,
    pub id_field: Option<String>,
    pub empty: bool,
    pub duplicate_ids: usize,
    pub sha256: String,
    pub bytes: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NormalizedFileEntry {
    pub file: String,
    pub root_type: String,
    pub count: usize,
    pub sha256: String,
    pub bytes: u64,
}

#[derive(Debug, Clone)]
pub struct InventoryOutcome {
    pub inputs: Vec<InputRecord>,
    pub outputs: Vec<ArtifactRecord>,
    pub summary: Value,
    pub errors: Vec<Issue>,
    pub warnings: Vec<Issue>,
}

/// Reads the source tables and existing normalized artifacts without writing
/// to the repository. The source table index intentionally mirrors the
/// TypeScript builder's `tables-index.json` shape so parity can be checked
/// field-for-field.
pub fn inventory(root: &Path) -> InventoryOutcome {
    let mut inputs = Vec::new();
    let outputs = Vec::new();
    let mut errors = Vec::new();
    let mut warnings = Vec::new();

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
        return finish(InventoryData::default(), inputs, outputs, errors, warnings);
    }

    let mut data = InventoryData::default();
    read_source_tables(root, &mut data, &mut inputs, &mut errors, &mut warnings);
    read_normalized_files(root, &mut data, &mut inputs, &mut errors, &mut warnings);

    finish(data, inputs, outputs, errors, warnings)
}

#[derive(Debug, Default)]
struct InventoryData {
    table_index: Vec<TableIndexEntry>,
    source_records: usize,
    source_bytes: u64,
    empty_tables: Vec<String>,
    duplicate_id_tables: usize,
    normalized_files: Vec<NormalizedFileEntry>,
    normalized_bytes: u64,
}

fn read_source_tables(
    root: &Path,
    data: &mut InventoryData,
    inputs: &mut Vec<InputRecord>,
    errors: &mut Vec<Issue>,
    warnings: &mut Vec<Issue>,
) {
    let directory = Path::new(SOURCE_TABLES_DIR);
    let files = match json_files(&root.join(directory), directory, "INVENTORY_SOURCE_DIR") {
        Ok(files) => files,
        Err(issue) => {
            errors.push(*issue);
            return;
        }
    };

    for (file, path) in files {
        let display_path = format!("{SOURCE_TABLES_DIR}/{file}");
        let bytes = match fs::read(&path) {
            Ok(bytes) => bytes,
            Err(error) => {
                let exists = !matches!(error.kind(), ErrorKind::NotFound);
                let mut record = InputRecord::new("source-table", display_path.clone());
                record.exists = Some(exists);
                inputs.push(record);
                let code = if exists {
                    "INVENTORY_TABLE_READ_FAILED"
                } else {
                    "INVENTORY_TABLE_MISSING"
                };
                errors.push(
                    Issue::error(code, format!("Could not read {display_path}: {error}"))
                        .with_path(display_path)
                        .with_details(json!({ "kind": format!("{:?}", error.kind()) })),
                );
                continue;
            }
        };

        let sha256 = hash_bytes(&bytes);
        let byte_len = bytes.len() as u64;
        let mut record = InputRecord::new("source-table", display_path.clone());
        record.sha256 = Some(sha256.clone());
        record.bytes = Some(byte_len);
        record.exists = Some(true);
        inputs.push(record);
        data.source_bytes += byte_len;

        let value = match parse_json(&bytes) {
            Ok(value) => value,
            Err(error) => {
                errors.push(
                    Issue::error(
                        "INVENTORY_TABLE_INVALID_JSON",
                        format!("Invalid JSON in {display_path}: {error}"),
                    )
                    .with_path(display_path),
                );
                continue;
            }
        };
        let rows = match value {
            Value::Array(rows) => rows,
            _ => {
                errors.push(
                    Issue::error(
                        "INVENTORY_TABLE_NOT_ARRAY",
                        format!("{display_path} must contain a top-level array."),
                    )
                    .with_path(display_path),
                );
                continue;
            }
        };

        let mut field_names = Vec::new();
        let mut seen_fields = HashSet::new();
        let mut ids = Vec::new();
        let mut id_field = None;

        if let Some(first) = rows.first() {
            if let Some(object) = first.as_object() {
                if object.contains_key("ID") {
                    id_field = Some("ID".to_string());
                }
            }
        }

        for row in &rows {
            if let Some(object) = row.as_object() {
                for key in object.keys() {
                    if seen_fields.insert(key.clone()) {
                        field_names.push(key.clone());
                    }
                }
            }
            if id_field.is_some() {
                ids.push(id_string(row));
            }
        }

        let duplicate_ids = if ids.is_empty() {
            0
        } else {
            ids.len() - ids.iter().collect::<HashSet<_>>().len()
        };
        if duplicate_ids > 0 {
            data.duplicate_id_tables += 1;
        }

        let name = file.trim_end_matches(".json").to_string();
        let empty = rows.is_empty();
        if empty {
            data.empty_tables.push(name.clone());
            warnings.push(
                Issue::warning(
                    "EMPTY_SOURCE_TABLE",
                    format!("The source table {display_path} contains no records."),
                )
                .with_path(display_path.clone()),
            );
        }

        data.source_records += rows.len();
        data.table_index.push(TableIndexEntry {
            name,
            file,
            records: rows.len(),
            fields: field_names.len(),
            field_names,
            id_field,
            empty,
            duplicate_ids,
            sha256,
            bytes: byte_len,
        });
    }
}

fn read_normalized_files(
    root: &Path,
    data: &mut InventoryData,
    inputs: &mut Vec<InputRecord>,
    errors: &mut Vec<Issue>,
    warnings: &mut Vec<Issue>,
) {
    let directory = Path::new(NORMALIZED_DIR);
    let files = match json_files(&root.join(directory), directory, "INVENTORY_NORMALIZED_DIR") {
        Ok(files) => files,
        Err(issue) => {
            errors.push(*issue);
            return;
        }
    };

    for (file, path) in files {
        let display_path = format!("{NORMALIZED_DIR}/{file}");
        let bytes = match fs::read(&path) {
            Ok(bytes) => bytes,
            Err(error) => {
                let exists = !matches!(error.kind(), ErrorKind::NotFound);
                let mut record = InputRecord::new("normalized", display_path.clone());
                record.exists = Some(exists);
                inputs.push(record);
                let code = if exists {
                    "INVENTORY_NORMALIZED_READ_FAILED"
                } else {
                    "INVENTORY_NORMALIZED_MISSING"
                };
                errors.push(
                    Issue::error(code, format!("Could not read {display_path}: {error}"))
                        .with_path(display_path)
                        .with_details(json!({ "kind": format!("{:?}", error.kind()) })),
                );
                continue;
            }
        };

        let sha256 = hash_bytes(&bytes);
        let byte_len = bytes.len() as u64;
        let mut record = InputRecord::new("normalized", display_path.clone());
        record.sha256 = Some(sha256.clone());
        record.bytes = Some(byte_len);
        record.exists = Some(true);
        inputs.push(record);
        data.normalized_bytes += byte_len;

        let value = match parse_json(&bytes) {
            Ok(value) => value,
            Err(error) => {
                errors.push(
                    Issue::error(
                        "INVENTORY_NORMALIZED_INVALID_JSON",
                        format!("Invalid JSON in {display_path}: {error}"),
                    )
                    .with_path(display_path),
                );
                continue;
            }
        };

        let (root_type, count) = match &value {
            Value::Array(rows) => ("array".to_string(), rows.len()),
            Value::Object(object) => ("object".to_string(), object.len()),
            Value::Null => ("null".to_string(), 0),
            Value::Bool(_) => ("boolean".to_string(), 1),
            Value::Number(_) => ("number".to_string(), 1),
            Value::String(_) => ("string".to_string(), 1),
        };

        if !matches!(value, Value::Array(_) | Value::Object(_)) {
            warnings.push(
                Issue::warning(
                    "NORMALIZED_ROOT_UNEXPECTED",
                    format!(
                        "The normalized file {display_path} has a top-level {root_type}; arrays and objects are expected."
                    ),
                )
                .with_path(display_path.clone())
                .with_details(json!({ "rootType": root_type })),
            );
        }

        data.normalized_files.push(NormalizedFileEntry {
            file,
            root_type,
            count,
            sha256,
            bytes: byte_len,
        });
    }
}

fn json_files(
    directory: &Path,
    display_directory: &Path,
    code_prefix: &str,
) -> Result<Vec<(String, PathBuf)>, Box<Issue>> {
    let display = display_directory.display().to_string().replace('\\', "/");
    let entries = match fs::read_dir(directory) {
        Ok(entries) => entries,
        Err(error) => {
            let exists = !matches!(error.kind(), ErrorKind::NotFound);
            let code = if exists {
                format!("{code_prefix}_READ_FAILED")
            } else {
                format!("{code_prefix}_MISSING")
            };
            return Err(Box::new(
                Issue::error(code, format!("Could not read {display}: {error}"))
                    .with_path(display)
                    .with_details(json!({ "kind": format!("{:?}", error.kind()) })),
            ));
        }
    };

    let mut files = Vec::new();
    for entry in entries {
        let entry = match entry {
            Ok(entry) => entry,
            Err(error) => {
                return Err(Box::new(
                    Issue::error(
                        format!("{code_prefix}_ENTRY_READ_FAILED"),
                        format!("Could not read an entry in {display}: {error}"),
                    )
                    .with_path(display.clone())
                    .with_details(json!({ "kind": format!("{:?}", error.kind()) })),
                ));
            }
        };

        let file_type = match entry.file_type() {
            Ok(file_type) => file_type,
            Err(error) => {
                return Err(Box::new(
                    Issue::error(
                        format!("{code_prefix}_ENTRY_TYPE_FAILED"),
                        format!("Could not inspect an entry in {display}: {error}"),
                    )
                    .with_path(display.clone())
                    .with_details(json!({ "kind": format!("{:?}", error.kind()) })),
                ));
            }
        };
        if !file_type.is_file() {
            continue;
        }

        let file = entry.file_name().to_string_lossy().to_string();
        if !file.ends_with(".json") {
            continue;
        }
        files.push((file, entry.path()));
    }

    files.sort_by(|left, right| left.0.cmp(&right.0));
    Ok(files)
}

fn parse_json(bytes: &[u8]) -> Result<Value, serde_json::Error> {
    let bytes = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    serde_json::from_slice(bytes)
}

fn id_string(row: &Value) -> String {
    match row {
        Value::Object(object) => object
            .get("ID")
            .map(js_string)
            .unwrap_or_else(|| "undefined".to_string()),
        _ => "undefined".to_string(),
    }
}

fn js_string(value: &Value) -> String {
    match value {
        Value::Null => "null".to_string(),
        Value::Bool(value) => value.to_string(),
        Value::Number(value) => {
            if let Some(integer) = value.as_i64() {
                integer.to_string()
            } else if let Some(integer) = value.as_u64() {
                integer.to_string()
            } else if let Some(float) = value.as_f64() {
                if float.is_finite() && float.fract() == 0.0 {
                    format!("{float:.0}")
                } else {
                    float.to_string()
                }
            } else {
                value.to_string()
            }
        }
        Value::String(value) => value.clone(),
        Value::Array(values) => values
            .iter()
            .map(|value| match value {
                Value::Null => String::new(),
                value => js_string(value),
            })
            .collect::<Vec<_>>()
            .join(","),
        Value::Object(_) => "[object Object]".to_string(),
    }
}

fn finish(
    data: InventoryData,
    inputs: Vec<InputRecord>,
    outputs: Vec<ArtifactRecord>,
    errors: Vec<Issue>,
    warnings: Vec<Issue>,
) -> InventoryOutcome {
    let summary = json!({
        "source": {
            "directory": SOURCE_TABLES_DIR,
            "tables": data.table_index.len(),
            "records": data.source_records,
            "emptyTables": data.empty_tables,
            "duplicateIdTables": data.duplicate_id_tables,
            "totalBytes": data.source_bytes,
            "tableIndex": data.table_index
        },
        "normalized": {
            "directory": NORMALIZED_DIR,
            "files": data.normalized_files.len(),
            "totalBytes": data.normalized_bytes,
            "fileIndex": data.normalized_files
        },
        "errors": errors.len(),
        "warnings": warnings.len()
    });

    InventoryOutcome {
        inputs,
        outputs,
        summary,
        errors,
        warnings,
    }
}

#[cfg(test)]
mod tests {
    use super::{NORMALIZED_DIR, SOURCE_TABLES_DIR, inventory};
    use serde_json::json;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn fixture_root() -> std::path::PathBuf {
        let suffix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system time must be after the Unix epoch")
            .as_nanos();
        std::env::temp_dir().join(format!("zeroera-inventory-{}-{suffix}", std::process::id()))
    }

    #[test]
    fn inventories_tables_and_normalized_files_without_writes() {
        let root = fixture_root();
        fs::create_dir_all(root.join(SOURCE_TABLES_DIR)).unwrap();
        fs::create_dir_all(root.join(NORMALIZED_DIR)).unwrap();

        fs::write(
            root.join(SOURCE_TABLES_DIR).join("Alpha.json"),
            br#"[{"ID":1,"Name":"one"},{"ID":2,"Name":"two"}]"#,
        )
        .unwrap();
        fs::write(root.join(SOURCE_TABLES_DIR).join("Empty.json"), b"[]").unwrap();
        fs::write(
            root.join(NORMALIZED_DIR).join("array.json"),
            br#"[{"id":1},{"id":2}]"#,
        )
        .unwrap();
        fs::write(
            root.join(NORMALIZED_DIR).join("object.json"),
            br#"{"one":1,"two":2}"#,
        )
        .unwrap();

        let before = directory_snapshot(&root);
        let outcome = inventory(&root);
        let after = directory_snapshot(&root);

        assert_eq!(before, after, "inventory must not write to the root");
        assert!(outcome.errors.is_empty(), "{:?}", outcome.errors);
        assert_eq!(outcome.summary["source"]["tables"], 2);
        assert_eq!(outcome.summary["source"]["records"], 2);
        assert_eq!(outcome.summary["source"]["emptyTables"], json!(["Empty"]));
        assert_eq!(outcome.summary["source"]["tableIndex"][0]["name"], "Alpha");
        assert_eq!(
            outcome.summary["source"]["tableIndex"][0]["fieldNames"],
            json!(["ID", "Name"])
        );
        assert_eq!(outcome.summary["source"]["tableIndex"][0]["records"], 2);
        assert_eq!(outcome.summary["normalized"]["files"], 2);
        assert_eq!(
            outcome.summary["normalized"]["fileIndex"][0]["rootType"],
            "array"
        );
        assert_eq!(outcome.summary["normalized"]["fileIndex"][0]["count"], 2);
        assert_eq!(
            outcome.summary["normalized"]["fileIndex"][1]["rootType"],
            "object"
        );
        assert_eq!(outcome.summary["normalized"]["fileIndex"][1]["count"], 2);
        assert_eq!(outcome.inputs.len(), 4);
        assert_eq!(outcome.warnings.len(), 1);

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
