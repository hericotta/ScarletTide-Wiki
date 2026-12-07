use crate::contract::{InputRecord, Issue};
use crate::hashing::hash_bytes;
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

pub const SOURCE_TABLES_DIR: &str = "data/source/game-tables/ScarletTide-ZeroEra-GameTables";

#[derive(Debug, Clone)]
pub struct SourceTable {
    pub name: String,
    pub file: String,
    pub display_directory: String,
    pub rows: Vec<Value>,
    pub sha256: String,
    pub bytes: u64,
}

impl SourceTable {
    pub fn display_path(&self) -> String {
        format!("{}/{}", self.display_directory, self.file)
    }
}

#[derive(Debug, Default)]
pub struct LoadedTables {
    pub tables: BTreeMap<String, SourceTable>,
    pub inputs: Vec<InputRecord>,
    pub errors: Vec<Issue>,
}

/// Loads every extracted source table into memory. This function is strictly
/// read-only and preserves the complete parsed row objects, including fields
/// that no current domain projection understands.
pub fn load(root: &Path) -> LoadedTables {
    if !root.is_dir() {
        let mut loaded = LoadedTables::default();
        loaded.errors.push(
            Issue::error(
                "SOURCE_ROOT_NOT_FOUND",
                format!(
                    "The repository root does not exist or is not a directory: {}",
                    root.display()
                ),
            )
            .with_path(root.display().to_string()),
        );
        return loaded;
    }

    load_directory(&root.join(SOURCE_TABLES_DIR), SOURCE_TABLES_DIR)
}

/// Loads a directory of JSON tables directly. `display_directory` is used only
/// in diagnostics and input records; it never affects which files are read.
pub fn load_directory(directory: &Path, display_directory: &str) -> LoadedTables {
    let mut loaded = LoadedTables::default();
    let display = display_directory.to_string();
    let files = match json_files(directory, &display) {
        Ok(files) => files,
        Err(issue) => {
            loaded.errors.push(*issue);
            return loaded;
        }
    };

    for (file, path) in files {
        let display_path = format!("{display}/{file}");
        let bytes = match fs::read(&path) {
            Ok(bytes) => bytes,
            Err(error) => {
                let exists = !matches!(error.kind(), ErrorKind::NotFound);
                let mut record = InputRecord::new("source-table", display_path.clone());
                record.exists = Some(exists);
                loaded.inputs.push(record);
                let code = if exists {
                    "SOURCE_TABLE_READ_FAILED"
                } else {
                    "SOURCE_TABLE_MISSING"
                };
                loaded.errors.push(
                    Issue::error(code, format!("Could not read {display_path}: {error}"))
                        .with_path(display_path)
                        .with_details(serde_json::json!({
                            "kind": format!("{:?}", error.kind())
                        })),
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
        loaded.inputs.push(record);

        let value = match parse_json(&bytes) {
            Ok(value) => value,
            Err(error) => {
                loaded.errors.push(
                    Issue::error(
                        "SOURCE_TABLE_INVALID_JSON",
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
                loaded.errors.push(
                    Issue::error(
                        "SOURCE_TABLE_NOT_ARRAY",
                        format!("{display_path} must contain a top-level array."),
                    )
                    .with_path(display_path),
                );
                continue;
            }
        };

        let name = file.trim_end_matches(".json").to_string();
        loaded.tables.insert(
            name.clone(),
            SourceTable {
                name,
                file,
                display_directory: display.clone(),
                rows,
                sha256,
                bytes: byte_len,
            },
        );
    }

    loaded
}

fn json_files(
    directory: &Path,
    display_directory: &str,
) -> Result<Vec<(String, PathBuf)>, Box<Issue>> {
    let display = display_directory.replace('\\', "/");
    let entries = match fs::read_dir(directory) {
        Ok(entries) => entries,
        Err(error) => {
            let exists = !matches!(error.kind(), ErrorKind::NotFound);
            let code = if exists {
                "SOURCE_DIR_READ_FAILED"
            } else {
                "SOURCE_DIR_MISSING"
            };
            return Err(Box::new(
                Issue::error(code, format!("Could not read {display}: {error}"))
                    .with_path(display)
                    .with_details(serde_json::json!({
                        "kind": format!("{:?}", error.kind())
                    })),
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
                        "SOURCE_DIR_ENTRY_READ_FAILED",
                        format!("Could not read an entry in {display}: {error}"),
                    )
                    .with_path(display.clone())
                    .with_details(serde_json::json!({
                        "kind": format!("{:?}", error.kind())
                    })),
                ));
            }
        };
        let file_type = match entry.file_type() {
            Ok(file_type) => file_type,
            Err(error) => {
                return Err(Box::new(
                    Issue::error(
                        "SOURCE_DIR_ENTRY_TYPE_FAILED",
                        format!("Could not inspect an entry in {display}: {error}"),
                    )
                    .with_path(display.clone())
                    .with_details(serde_json::json!({
                        "kind": format!("{:?}", error.kind())
                    })),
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

#[cfg(test)]
mod tests {
    use super::{SOURCE_TABLES_DIR, load};
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn fixture_root() -> std::path::PathBuf {
        let suffix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system time must be after the Unix epoch")
            .as_nanos();
        std::env::temp_dir().join(format!(
            "zeroera-source-tables-{}-{suffix}",
            std::process::id()
        ))
    }

    #[test]
    fn loads_all_rows_and_preserves_unknown_fields_without_writes() {
        let root = fixture_root();
        let directory = root.join(SOURCE_TABLES_DIR);
        fs::create_dir_all(&directory).unwrap();
        fs::write(
            directory.join("Alpha.json"),
            br#"[{"ID":1,"Unknown":{"Nested":true}},{"ID":2,"Name":null}]"#,
        )
        .unwrap();
        fs::write(directory.join("Empty.json"), b"[]").unwrap();

        let before = directory_snapshot(&root);
        let loaded = load(&root);
        let after = directory_snapshot(&root);

        assert_eq!(before, after, "loading source tables must not write");
        assert!(loaded.errors.is_empty(), "{:?}", loaded.errors);
        assert_eq!(loaded.tables.len(), 2);
        assert_eq!(loaded.tables["Alpha"].rows.len(), 2);
        assert_eq!(
            loaded.tables["Alpha"].rows[0]["Unknown"]["Nested"],
            serde_json::json!(true)
        );
        assert!(loaded.tables["Empty"].rows.is_empty());
        assert_eq!(loaded.inputs.len(), 2);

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
