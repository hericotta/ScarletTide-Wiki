use crate::contract::{ArtifactRecord, InputRecord, Issue};
use crate::hashing::hash_bytes;
use crate::js::{js_string, type_family, value_type};
use serde::Serialize;
use serde_json::{Value, json};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

pub const SOURCE_TABLES_DIR: &str = "data/source/game-tables/ScarletTide-ZeroEra-GameTables";

// Exact identifier names only. The detector must not infer a primary key from
// an arbitrary field name or from a value heuristic.
const ID_FIELD_CANDIDATES: [&str; 4] = ["ID", "id", "Key", "key"];

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldSchema {
    pub name: String,
    pub present: usize,
    pub missing: usize,
    pub nulls: usize,
    pub types: BTreeMap<String, usize>,
    pub mixed_types: bool,
    pub array_item_types: Vec<String>,
    pub object_keys: Vec<String>,
    pub max_depth: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TableSchema {
    pub name: String,
    pub file: String,
    pub records: usize,
    pub object_records: usize,
    pub non_object_records: usize,
    pub fields: usize,
    pub empty: bool,
    pub duplicate_ids: usize,
    pub id_field: Option<String>,
    pub id_type: String,
    pub id_unique: bool,
    pub field_index: Vec<FieldSchema>,
    pub sha256: String,
    pub bytes: u64,
}

#[derive(Debug, Clone)]
pub struct SchemaDetectOutcome {
    pub inputs: Vec<InputRecord>,
    pub outputs: Vec<ArtifactRecord>,
    pub summary: Value,
    pub errors: Vec<Issue>,
    pub warnings: Vec<Issue>,
}

#[derive(Debug, Default)]
struct SchemaData {
    table_index: Vec<TableSchema>,
    records: usize,
    object_records: usize,
    non_object_records: usize,
    total_bytes: u64,
    empty_tables: Vec<String>,
    tables_without_id: Vec<String>,
    duplicate_id_tables: usize,
    mixed_type_fields: usize,
    tables_with_mixed_types: usize,
    unique_field_names: HashSet<String>,
}

/// Reads all extracted source tables and infers a deterministic structural
/// schema. The source directory is read-only; no files are written.
pub fn detect(root: &Path) -> SchemaDetectOutcome {
    let mut inputs = Vec::new();
    let outputs = Vec::new();
    let mut errors = Vec::new();
    let mut warnings = Vec::new();
    let mut data = SchemaData::default();

    if !root.is_dir() {
        errors.push(
            Issue::error(
                "SCHEMA_ROOT_NOT_FOUND",
                format!(
                    "The repository root does not exist or is not a directory: {}",
                    root.display()
                ),
            )
            .with_path(root.display().to_string()),
        );
        return finish(data, inputs, outputs, errors, warnings);
    }

    let directory = Path::new(SOURCE_TABLES_DIR);
    let files = match json_files(&root.join(directory), directory) {
        Ok(files) => files,
        Err(issue) => {
            errors.push(*issue);
            return finish(data, inputs, outputs, errors, warnings);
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
                    "SCHEMA_TABLE_READ_FAILED"
                } else {
                    "SCHEMA_TABLE_MISSING"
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

        let value = match parse_json(&bytes) {
            Ok(value) => value,
            Err(error) => {
                errors.push(
                    Issue::error(
                        "SCHEMA_TABLE_INVALID_JSON",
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
                        "SCHEMA_TABLE_NOT_ARRAY",
                        format!("{display_path} must contain a top-level array."),
                    )
                    .with_path(display_path),
                );
                continue;
            }
        };

        let schema = inspect_table(file, &rows, sha256, byte_len);
        data.records += schema.records;
        data.object_records += schema.object_records;
        data.non_object_records += schema.non_object_records;
        data.total_bytes += schema.bytes;
        data.mixed_type_fields += schema
            .field_index
            .iter()
            .filter(|field| field.mixed_types)
            .count();
        if schema.field_index.iter().any(|field| field.mixed_types) {
            data.tables_with_mixed_types += 1;
        }
        if schema.empty {
            data.empty_tables.push(schema.name.clone());
            warnings.push(
                Issue::warning(
                    "EMPTY_SOURCE_TABLE",
                    format!("The source table {display_path} contains no records."),
                )
                .with_path(display_path.clone()),
            );
        }
        if schema.id_field.is_none() && !schema.empty {
            data.tables_without_id.push(schema.name.clone());
            warnings.push(
                Issue::warning(
                    "SCHEMA_ID_FIELD_MISSING",
                    format!("The source table {display_path} has no exact ID/id/Key/key field."),
                )
                .with_path(display_path.clone()),
            );
        }
        if schema.duplicate_ids > 0 {
            data.duplicate_id_tables += 1;
            warnings.push(
                Issue::warning(
                    "SCHEMA_DUPLICATE_IDS",
                    format!(
                        "The source table {display_path} contains {} duplicate ID value(s) after JavaScript-style coercion.",
                        schema.duplicate_ids
                    ),
                )
                .with_path(display_path.clone())
                .with_details(json!({
                    "idField": schema.id_field,
                    "duplicates": schema.duplicate_ids
                })),
            );
        }
        if schema.non_object_records > 0 {
            warnings.push(
                Issue::warning(
                    "SCHEMA_NON_OBJECT_ROWS",
                    format!(
                        "The source table {display_path} contains {} non-object row(s); those rows were excluded from field inference.",
                        schema.non_object_records
                    ),
                )
                .with_path(display_path.clone())
                .with_details(json!({ "rows": schema.non_object_records })),
            );
        }
        let mixed_fields: Vec<&str> = schema
            .field_index
            .iter()
            .filter(|field| field.mixed_types)
            .map(|field| field.name.as_str())
            .collect();
        if !mixed_fields.is_empty() {
            warnings.push(
                Issue::warning(
                    "SCHEMA_MIXED_FIELD_TYPES",
                    format!(
                        "The source table {display_path} contains {} field(s) with mixed non-null types.",
                        mixed_fields.len()
                    ),
                )
                .with_path(display_path.clone())
                .with_details(json!({ "fields": mixed_fields })),
            );
        }

        for field in &schema.field_index {
            data.unique_field_names.insert(field.name.clone());
        }
        data.table_index.push(schema);
    }

    finish(data, inputs, outputs, errors, warnings)
}

fn inspect_table(file: String, rows: &[Value], sha256: String, bytes: u64) -> TableSchema {
    let mut field_index = Vec::new();
    let mut field_positions = HashMap::new();
    let mut object_records = 0usize;
    let mut non_object_records = 0usize;

    for row in rows {
        let Some(object) = row.as_object() else {
            non_object_records += 1;
            continue;
        };
        object_records += 1;

        for (name, value) in object {
            let position = match field_positions.get(name) {
                Some(position) => *position,
                None => {
                    let position = field_index.len();
                    field_positions.insert(name.clone(), position);
                    field_index.push(FieldSchema {
                        name: name.clone(),
                        present: 0,
                        missing: 0,
                        nulls: 0,
                        types: BTreeMap::new(),
                        mixed_types: false,
                        array_item_types: Vec::new(),
                        object_keys: Vec::new(),
                        max_depth: 0,
                    });
                    position
                }
            };

            let field = &mut field_index[position];
            field.present += 1;
            if value.is_null() {
                field.nulls += 1;
            }
            *field
                .types
                .entry(value_type(value).to_string())
                .or_insert(0) += 1;

            let mut array_item_types = BTreeSet::new();
            let mut object_keys = BTreeSet::new();
            collect_shape(
                value,
                1,
                &mut array_item_types,
                &mut object_keys,
                &mut field.max_depth,
            );
            field.array_item_types.extend(array_item_types);
            field.object_keys.extend(object_keys);
        }
    }

    for field in &mut field_index {
        field.missing = object_records.saturating_sub(field.present);
        field.array_item_types.sort();
        field.array_item_types.dedup();
        field.object_keys.sort();
        field.object_keys.dedup();
        let families: BTreeSet<&str> = field
            .types
            .keys()
            .filter(|value_type| value_type.as_str() != "null")
            .map(|value_type| type_family(value_type))
            .collect();
        field.mixed_types = families.len() > 1;
    }

    let id_field = ID_FIELD_CANDIDATES
        .iter()
        .find(|candidate| field_positions.contains_key(**candidate))
        .map(|candidate| (*candidate).to_string());

    let mut ids = Vec::new();
    let mut missing_ids = 0usize;
    let mut null_ids = 0usize;
    if let Some(id_field) = &id_field {
        for row in rows {
            let Some(object) = row.as_object() else {
                continue;
            };
            match object.get(id_field) {
                Some(value) => {
                    if value.is_null() {
                        null_ids += 1;
                    }
                    ids.push(js_string(value));
                }
                None => missing_ids += 1,
            }
        }
    }
    let duplicate_ids = if ids.is_empty() {
        0
    } else {
        ids.len() - ids.iter().collect::<HashSet<_>>().len()
    };
    let id_unique = id_field.is_some()
        && non_object_records == 0
        && missing_ids == 0
        && null_ids == 0
        && duplicate_ids == 0;

    let id_type = id_field
        .as_ref()
        .and_then(|id_field| field_positions.get(id_field))
        .map(|position| &field_index[*position])
        .map(id_type)
        .unwrap_or_else(|| "unknown".to_string());

    TableSchema {
        name: file.trim_end_matches(".json").to_string(),
        file,
        records: rows.len(),
        object_records,
        non_object_records,
        fields: field_index.len(),
        empty: rows.is_empty(),
        duplicate_ids,
        id_field,
        id_type,
        id_unique,
        field_index,
        sha256,
        bytes,
    }
}

fn id_type(field: &FieldSchema) -> String {
    let non_null: Vec<&str> = field
        .types
        .keys()
        .filter(|value_type| value_type.as_str() != "null")
        .map(String::as_str)
        .collect();
    if non_null.is_empty() {
        return "null".to_string();
    }
    if non_null.len() == 1 {
        return non_null[0].to_string();
    }
    let families: BTreeSet<&str> = non_null
        .iter()
        .map(|value_type| type_family(value_type))
        .collect();
    if families.len() == 1 {
        families.into_iter().next().unwrap_or("unknown").to_string()
    } else {
        "mixed".to_string()
    }
}

fn collect_shape(
    value: &Value,
    depth: u32,
    array_item_types: &mut BTreeSet<String>,
    object_keys: &mut BTreeSet<String>,
    max_depth: &mut u32,
) {
    *max_depth = (*max_depth).max(depth);
    match value {
        Value::Array(items) => {
            for item in items {
                array_item_types.insert(value_type(item).to_string());
                collect_shape(item, depth + 1, array_item_types, object_keys, max_depth);
            }
        }
        Value::Object(object) => {
            for (key, nested) in object {
                object_keys.insert(key.clone());
                collect_shape(nested, depth + 1, array_item_types, object_keys, max_depth);
            }
        }
        _ => {}
    }
}

fn json_files(
    directory: &Path,
    display_directory: &Path,
) -> Result<Vec<(String, PathBuf)>, Box<Issue>> {
    let display = display_directory.display().to_string().replace('\\', "/");
    let entries = match fs::read_dir(directory) {
        Ok(entries) => entries,
        Err(error) => {
            let exists = !matches!(error.kind(), ErrorKind::NotFound);
            let code = if exists {
                "SCHEMA_SOURCE_DIR_READ_FAILED"
            } else {
                "SCHEMA_SOURCE_DIR_MISSING"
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
                        "SCHEMA_SOURCE_DIR_ENTRY_READ_FAILED",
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
                        "SCHEMA_SOURCE_DIR_ENTRY_TYPE_FAILED",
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

fn finish(
    data: SchemaData,
    inputs: Vec<InputRecord>,
    outputs: Vec<ArtifactRecord>,
    errors: Vec<Issue>,
    warnings: Vec<Issue>,
) -> SchemaDetectOutcome {
    let field_entries: usize = data.table_index.iter().map(|table| table.fields).sum();
    let summary = json!({
        "directory": SOURCE_TABLES_DIR,
        "tables": data.table_index.len(),
        "records": data.records,
        "objectRecords": data.object_records,
        "nonObjectRecords": data.non_object_records,
        "fieldEntries": field_entries,
        "uniqueFieldNames": data.unique_field_names.len(),
        "emptyTables": data.empty_tables,
        "tablesWithoutId": data.tables_without_id,
        "duplicateIdTables": data.duplicate_id_tables,
        "mixedTypeFields": data.mixed_type_fields,
        "tablesWithMixedTypes": data.tables_with_mixed_types,
        "totalBytes": data.total_bytes,
        "tableIndex": data.table_index,
        "errors": errors.len(),
        "warnings": warnings.len()
    });

    SchemaDetectOutcome {
        inputs,
        outputs,
        summary,
        errors,
        warnings,
    }
}

#[cfg(test)]
mod tests {
    use super::{SOURCE_TABLES_DIR, detect};
    use serde_json::json;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn fixture_root() -> std::path::PathBuf {
        let suffix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system time must be after the Unix epoch")
            .as_nanos();
        std::env::temp_dir().join(format!(
            "zeroera-schema-detect-{}-{suffix}",
            std::process::id()
        ))
    }

    #[test]
    fn detects_fields_ids_shapes_and_empty_tables_without_writes() {
        let root = fixture_root();
        let tables = root.join(SOURCE_TABLES_DIR);
        fs::create_dir_all(&tables).unwrap();
        fs::write(
            tables.join("Alpha.json"),
            br#"[
                {"ID":1,"Name":"one","Tags":["a","b"],"Meta":{"Rank":1},"Optional":null,"Numeric":1,"Mixed":1},
                {"ID":2,"Name":"two","Tags":[],"Meta":{"Rank":2},"Mixed":"two"},
                {"ID":2,"Name":null,"Tags":null,"Meta":null,"Mixed":true}
            ]"#,
        )
        .unwrap();
        fs::write(
            tables.join("MixedRows.json"),
            br#"[{"ID":1,"Name":"one"},2]"#,
        )
        .unwrap();
        fs::write(tables.join("Empty.json"), b"[]").unwrap();

        let before = directory_snapshot(&root);
        let outcome = detect(&root);
        let after = directory_snapshot(&root);

        assert_eq!(before, after, "schema detection must not write to the root");
        assert!(outcome.errors.is_empty(), "{:?}", outcome.errors);
        assert_eq!(outcome.summary["tables"], 3);
        assert_eq!(outcome.summary["records"], 5);
        assert_eq!(outcome.summary["objectRecords"], 4);
        assert_eq!(outcome.summary["nonObjectRecords"], 1);
        assert_eq!(outcome.summary["emptyTables"], json!(["Empty"]));
        assert_eq!(outcome.summary["duplicateIdTables"], 1);
        assert_eq!(outcome.summary["mixedTypeFields"], 1);
        assert_eq!(outcome.summary["tablesWithMixedTypes"], 1);
        assert_eq!(outcome.summary["tablesWithoutId"], json!([]));
        assert_eq!(outcome.inputs.len(), 3);

        let alpha = outcome.summary["tableIndex"]
            .as_array()
            .unwrap()
            .iter()
            .find(|table| table["name"] == "Alpha")
            .unwrap();
        assert_eq!(alpha["idField"], "ID");
        assert_eq!(alpha["idType"], "integer");
        assert_eq!(alpha["idUnique"], false);
        assert_eq!(alpha["duplicateIds"], 1);
        assert_eq!(alpha["fields"], 7);

        let fields = alpha["fieldIndex"].as_array().unwrap();
        let name = fields.iter().find(|field| field["name"] == "Name").unwrap();
        assert_eq!(name["present"], 3);
        assert_eq!(name["nulls"], 1);
        assert_eq!(name["missing"], 0);
        assert_eq!(name["types"]["string"], 2);
        assert_eq!(name["types"]["null"], 1);

        let tags = fields.iter().find(|field| field["name"] == "Tags").unwrap();
        assert_eq!(tags["arrayItemTypes"], json!(["string"]));
        assert_eq!(tags["maxDepth"], 2);
        assert_eq!(tags["types"]["array"], 2);
        assert_eq!(tags["types"]["null"], 1);

        let meta = fields.iter().find(|field| field["name"] == "Meta").unwrap();
        assert_eq!(meta["objectKeys"], json!(["Rank"]));
        assert_eq!(meta["types"]["object"], 2);

        let mixed = fields
            .iter()
            .find(|field| field["name"] == "Mixed")
            .unwrap();
        assert_eq!(mixed["mixedTypes"], true);
        assert_eq!(mixed["types"]["integer"], 1);
        assert_eq!(mixed["types"]["string"], 1);
        assert_eq!(mixed["types"]["boolean"], 1);

        let mixed_rows = outcome.summary["tableIndex"]
            .as_array()
            .unwrap()
            .iter()
            .find(|table| table["name"] == "MixedRows")
            .unwrap();
        assert_eq!(mixed_rows["nonObjectRecords"], 1);
        assert_eq!(mixed_rows["idUnique"], false);

        assert!(
            outcome
                .warnings
                .iter()
                .any(|warning| warning.code == "EMPTY_SOURCE_TABLE")
        );
        assert!(
            outcome
                .warnings
                .iter()
                .any(|warning| warning.code == "SCHEMA_DUPLICATE_IDS")
        );
        assert!(
            outcome
                .warnings
                .iter()
                .any(|warning| warning.code == "SCHEMA_NON_OBJECT_ROWS")
        );
        assert!(
            outcome
                .warnings
                .iter()
                .any(|warning| warning.code == "SCHEMA_MIXED_FIELD_TYPES")
        );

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
