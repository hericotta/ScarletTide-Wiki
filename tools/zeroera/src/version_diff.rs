use crate::contract::{ArtifactRecord, InputRecord, Issue};
use crate::hashing::hash_bytes;
use crate::js::js_string;
use crate::source_tables::{self, LoadedTables, SOURCE_TABLES_DIR};
use serde::Serialize;
use serde_json::{Map, Value, json};
use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

const EXAMPLE_LIMIT: usize = 20;
const ID_CANDIDATES: [&str; 4] = ["ID", "id", "Key", "key"];

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TableDiff {
    pub name: String,
    pub status: String,
    pub identity: Option<String>,
    pub base_records: usize,
    pub target_records: usize,
    pub added: usize,
    pub removed: usize,
    pub changed: usize,
    pub unchanged: usize,
    pub missing_in_target: usize,
    pub unverified_additions: usize,
    pub added_ids: Vec<String>,
    pub removed_ids: Vec<String>,
    pub changed_ids: Vec<String>,
    pub missing_in_target_ids: Vec<String>,
    pub unverified_addition_ids: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct VersionDiffOutcome {
    pub inputs: Vec<InputRecord>,
    pub outputs: Vec<ArtifactRecord>,
    pub summary: Value,
    pub errors: Vec<Issue>,
    pub warnings: Vec<Issue>,
}

struct Snapshot {
    display: String,
    loaded: LoadedTables,
    complete: bool,
}

/// Compares two source snapshots without modifying either. A snapshot may be
/// a repository root or a directory of JSON tables. Missing records are not
/// called removals unless the target snapshot is explicitly declared complete.
pub fn diff(
    base_path: &Path,
    target_path: &Path,
    base_complete: bool,
    target_complete: bool,
) -> VersionDiffOutcome {
    let mut errors = Vec::new();
    let mut warnings = Vec::new();

    let base = match resolve_snapshot(base_path, "base", base_complete) {
        Ok(snapshot) => snapshot,
        Err(issue) => {
            errors.push(*issue);
            return finish(
                Vec::new(),
                Vec::new(),
                json!({
                    "base": base_path.display().to_string(),
                    "target": target_path.display().to_string(),
                    "baseComplete": false,
                    "targetComplete": false,
                    "baseTables": 0,
                    "targetTables": 0,
                    "baseRecords": 0,
                    "targetRecords": 0,
                    "tables": 0,
                    "tablesAdded": 0,
                    "tablesRemoved": 0,
                    "tablesIncomplete": 0,
                    "tablesUnkeyed": 0,
                    "tablesWithDuplicateIds": 0,
                    "recordsAdded": 0,
                    "recordsRemoved": 0,
                    "recordsChanged": 0,
                    "recordsUnchanged": 0,
                    "recordsMissingInTarget": 0,
                    "recordsUnverifiedAdditions": 0,
                    "diff": [],
                    "errors": 1,
                    "warnings": 0
                }),
                errors,
                warnings,
            );
        }
    };
    let target = match resolve_snapshot(target_path, "target", target_complete) {
        Ok(snapshot) => snapshot,
        Err(issue) => {
            errors.push(*issue);
            return finish(
                Vec::new(),
                Vec::new(),
                json!({
                    "base": base.display,
                    "target": target_path.display().to_string(),
                    "baseComplete": base.complete,
                    "targetComplete": false,
                    "baseTables": base.loaded.tables.len(),
                    "targetTables": 0,
                    "baseRecords": record_count(&base.loaded),
                    "targetRecords": 0,
                    "tables": base.loaded.tables.len(),
                    "tablesAdded": 0,
                    "tablesRemoved": 0,
                    "tablesIncomplete": base.loaded.tables.len(),
                    "tablesUnkeyed": 0,
                    "tablesWithDuplicateIds": 0,
                    "recordsAdded": 0,
                    "recordsRemoved": 0,
                    "recordsChanged": 0,
                    "recordsUnchanged": 0,
                    "recordsMissingInTarget": 0,
                    "recordsUnverifiedAdditions": 0,
                    "diff": [],
                    "errors": 1,
                    "warnings": 0
                }),
                errors,
                warnings,
            );
        }
    };

    errors.extend(base.loaded.errors.iter().cloned());
    errors.extend(target.loaded.errors.iter().cloned());

    let mut inputs = base.loaded.inputs.clone();
    for record in &mut inputs {
        record.role = "base-source-table".to_string();
    }
    let mut target_inputs = target.loaded.inputs.clone();
    for record in &mut target_inputs {
        record.role = "target-source-table".to_string();
    }
    inputs.extend(target_inputs);
    inputs.sort_by(|left, right| left.path.cmp(&right.path));

    let table_names: BTreeSet<&String> = base
        .loaded
        .tables
        .keys()
        .chain(target.loaded.tables.keys())
        .collect();
    let mut table_diffs = Vec::new();

    for name in table_names {
        let base_table = base.loaded.tables.get(name);
        let target_table = target.loaded.tables.get(name);
        let table_diff = match (base_table, target_table) {
            (Some(base_table), Some(target_table)) => compare_table(
                name,
                &base_table.rows,
                &target_table.rows,
                base.complete,
                target.complete,
                &mut warnings,
            ),
            (Some(base_table), None) => {
                let status = if target.complete {
                    "removedTable"
                } else {
                    "incompleteTable"
                };
                let removed = if target.complete {
                    base_table.rows.len()
                } else {
                    0
                };
                let missing = if target.complete {
                    0
                } else {
                    base_table.rows.len()
                };
                TableDiff {
                    name: name.clone(),
                    status: status.to_string(),
                    identity: identity_field(&base_table.rows),
                    base_records: base_table.rows.len(),
                    target_records: 0,
                    added: 0,
                    removed,
                    changed: 0,
                    unchanged: 0,
                    missing_in_target: missing,
                    unverified_additions: 0,
                    added_ids: Vec::new(),
                    removed_ids: if removed > 0 {
                        id_examples(&base_table.rows)
                    } else {
                        Vec::new()
                    },
                    changed_ids: Vec::new(),
                    missing_in_target_ids: if missing > 0 {
                        id_examples(&base_table.rows)
                    } else {
                        Vec::new()
                    },
                    unverified_addition_ids: Vec::new(),
                }
            }
            (None, Some(target_table)) => {
                let status = if base.complete {
                    "addedTable"
                } else {
                    "unverifiedTable"
                };
                let added = if base.complete {
                    target_table.rows.len()
                } else {
                    0
                };
                let unverified = if base.complete {
                    0
                } else {
                    target_table.rows.len()
                };
                TableDiff {
                    name: name.clone(),
                    status: status.to_string(),
                    identity: identity_field(&target_table.rows),
                    base_records: 0,
                    target_records: target_table.rows.len(),
                    added,
                    removed: 0,
                    changed: 0,
                    unchanged: 0,
                    missing_in_target: 0,
                    unverified_additions: unverified,
                    added_ids: if added > 0 {
                        id_examples(&target_table.rows)
                    } else {
                        Vec::new()
                    },
                    removed_ids: Vec::new(),
                    changed_ids: Vec::new(),
                    missing_in_target_ids: Vec::new(),
                    unverified_addition_ids: if unverified > 0 {
                        id_examples(&target_table.rows)
                    } else {
                        Vec::new()
                    },
                }
            }
            (None, None) => unreachable!("table names come from at least one snapshot"),
        };
        table_diffs.push(table_diff);
    }

    let tables_added = table_diffs
        .iter()
        .filter(|table| table.status == "addedTable")
        .count();
    let tables_removed = table_diffs
        .iter()
        .filter(|table| table.status == "removedTable")
        .count();
    let tables_incomplete = table_diffs
        .iter()
        .filter(|table| table.status == "incompleteTable")
        .count();
    let tables_unkeyed = table_diffs
        .iter()
        .filter(|table| table.status == "unkeyed")
        .count();
    let tables_with_duplicate_ids = table_diffs
        .iter()
        .filter(|table| table.status == "duplicateIds")
        .count();
    let records_added = table_diffs.iter().map(|table| table.added).sum::<usize>();
    let records_removed = table_diffs.iter().map(|table| table.removed).sum::<usize>();
    let records_changed = table_diffs.iter().map(|table| table.changed).sum::<usize>();
    let records_unchanged = table_diffs
        .iter()
        .map(|table| table.unchanged)
        .sum::<usize>();
    let records_missing = table_diffs
        .iter()
        .map(|table| table.missing_in_target)
        .sum::<usize>();
    let records_unverified = table_diffs
        .iter()
        .map(|table| table.unverified_additions)
        .sum::<usize>();

    if records_missing > 0 {
        warnings.push(
            Issue::warning(
                "VERSION_TARGET_INCOMPLETE",
                format!(
                    "{records_missing} record(s) exist in the base snapshot but not in the target. They are classified as missing, not removed, because the target is not declared complete."
                ),
            )
            .with_details(json!({ "missingInTarget": records_missing })),
        );
    }
    if records_unverified > 0 {
        warnings.push(
            Issue::warning(
                "VERSION_BASE_INCOMPLETE",
                format!(
                    "{records_unverified} record(s) exist only in the target. They are classified as unverified additions because the base is not declared complete."
                ),
            )
            .with_details(json!({ "unverifiedAdditions": records_unverified })),
        );
    }
    if tables_incomplete > 0 {
        warnings.push(
            Issue::warning(
                "VERSION_TABLES_INCOMPLETE",
                format!(
                    "{tables_incomplete} table(s) exist only in the base snapshot and are not classified as removed because the target is not declared complete."
                ),
            )
            .with_details(json!({ "tablesIncomplete": tables_incomplete })),
        );
    }
    if tables_unkeyed > 0 {
        warnings.push(
            Issue::warning(
                "VERSION_TABLE_UNKEYED",
                format!("{tables_unkeyed} table(s) have no exact ID field and were not compared row by row."),
            )
            .with_details(json!({ "tablesUnkeyed": tables_unkeyed })),
        );
    }
    if tables_with_duplicate_ids > 0 {
        warnings.push(
            Issue::warning(
                "VERSION_DUPLICATE_IDS",
                format!("{tables_with_duplicate_ids} table(s) contain duplicate IDs and were not compared row by row."),
            )
            .with_details(json!({ "tablesWithDuplicateIds": tables_with_duplicate_ids })),
        );
    }

    let summary = json!({
        "base": base.display,
        "target": target.display,
        "baseComplete": base.complete,
        "targetComplete": target.complete,
        "baseTables": base.loaded.tables.len(),
        "targetTables": target.loaded.tables.len(),
        "baseRecords": record_count(&base.loaded),
        "targetRecords": record_count(&target.loaded),
        "tables": table_diffs.len(),
        "tablesAdded": tables_added,
        "tablesRemoved": tables_removed,
        "tablesIncomplete": tables_incomplete,
        "tablesUnkeyed": tables_unkeyed,
        "tablesWithDuplicateIds": tables_with_duplicate_ids,
        "recordsAdded": records_added,
        "recordsRemoved": records_removed,
        "recordsChanged": records_changed,
        "recordsUnchanged": records_unchanged,
        "recordsMissingInTarget": records_missing,
        "recordsUnverifiedAdditions": records_unverified,
        "diff": table_diffs,
        "errors": errors.len(),
        "warnings": warnings.len()
    });

    finish(inputs, Vec::new(), summary, errors, warnings)
}

fn resolve_snapshot(
    path: &Path,
    label: &str,
    declared_complete: bool,
) -> Result<Snapshot, Box<Issue>> {
    if !path.exists() {
        return Err(Box::new(
            Issue::error(
                "VERSION_SNAPSHOT_MISSING",
                format!("The {label} snapshot does not exist: {}", path.display()),
            )
            .with_path(path.display().to_string()),
        ));
    }
    if !path.is_dir() {
        return Err(Box::new(
            Issue::error(
                "VERSION_SNAPSHOT_NOT_DIRECTORY",
                format!(
                    "The {label} snapshot is not a directory: {}",
                    path.display()
                ),
            )
            .with_path(path.display().to_string()),
        ));
    }

    let repository_tables = path.join(SOURCE_TABLES_DIR);
    let (directory, display) = if repository_tables.is_dir() {
        (
            repository_tables,
            format!("{}/{}", path.display(), SOURCE_TABLES_DIR),
        )
    } else {
        (path.to_path_buf(), path.display().to_string())
    };

    let loaded = source_tables::load_directory(&directory, &display);
    let complete = declared_complete && loaded.errors.is_empty();
    Ok(Snapshot {
        display,
        loaded,
        complete,
    })
}

fn compare_table(
    name: &str,
    base_rows: &[Value],
    target_rows: &[Value],
    base_complete: bool,
    target_complete: bool,
    warnings: &mut Vec<Issue>,
) -> TableDiff {
    if base_rows.is_empty() && target_rows.is_empty() {
        return TableDiff {
            name: name.to_string(),
            status: "compared".to_string(),
            identity: None,
            base_records: 0,
            target_records: 0,
            added: 0,
            removed: 0,
            changed: 0,
            unchanged: 0,
            missing_in_target: 0,
            unverified_additions: 0,
            added_ids: Vec::new(),
            removed_ids: Vec::new(),
            changed_ids: Vec::new(),
            missing_in_target_ids: Vec::new(),
            unverified_addition_ids: Vec::new(),
        };
    }

    let identity = identity_field(base_rows).or_else(|| identity_field(target_rows));
    let Some(identity) = identity else {
        if !base_rows.is_empty() || !target_rows.is_empty() {
            warnings.push(
                Issue::warning(
                    "VERSION_TABLE_UNKEYED",
                    format!(
                        "Table {name} has no exact ID/id/Key/key field; only record counts were compared."
                    ),
                )
                .with_details(json!({ "table": name })),
            );
        }
        return TableDiff {
            name: name.to_string(),
            status: "unkeyed".to_string(),
            identity: None,
            base_records: base_rows.len(),
            target_records: target_rows.len(),
            added: 0,
            removed: 0,
            changed: 0,
            unchanged: 0,
            missing_in_target: 0,
            unverified_additions: 0,
            added_ids: Vec::new(),
            removed_ids: Vec::new(),
            changed_ids: Vec::new(),
            missing_in_target_ids: Vec::new(),
            unverified_addition_ids: Vec::new(),
        };
    };

    let base_map = id_map(base_rows, &identity);
    let target_map = id_map(target_rows, &identity);
    if base_map.unkeyed_rows > 0 || target_map.unkeyed_rows > 0 {
        warnings.push(
            Issue::warning(
                "VERSION_TABLE_UNKEYED_ROWS",
                format!(
                    "Table {name} has rows without {} (base {}, target {}); record-level comparison was skipped.",
                    identity, base_map.unkeyed_rows, target_map.unkeyed_rows
                ),
            )
            .with_details(json!({
                "table": name,
                "identity": identity,
                "baseUnkeyedRows": base_map.unkeyed_rows,
                "targetUnkeyedRows": target_map.unkeyed_rows
            })),
        );
        return TableDiff {
            name: name.to_string(),
            status: "unkeyedRows".to_string(),
            identity: Some(identity),
            base_records: base_rows.len(),
            target_records: target_rows.len(),
            added: 0,
            removed: 0,
            changed: 0,
            unchanged: 0,
            missing_in_target: 0,
            unverified_additions: 0,
            added_ids: Vec::new(),
            removed_ids: Vec::new(),
            changed_ids: Vec::new(),
            missing_in_target_ids: Vec::new(),
            unverified_addition_ids: Vec::new(),
        };
    }
    if base_map.duplicates > 0 || target_map.duplicates > 0 {
        warnings.push(
            Issue::warning(
                "VERSION_DUPLICATE_IDS",
                format!(
                    "Table {name} has duplicate {} values (base {}, target {}); record-level comparison was skipped.",
                    identity, base_map.duplicates, target_map.duplicates
                ),
            )
            .with_details(json!({
                "table": name,
                "identity": identity,
                "baseDuplicates": base_map.duplicates,
                "targetDuplicates": target_map.duplicates
            })),
        );
        return TableDiff {
            name: name.to_string(),
            status: "duplicateIds".to_string(),
            identity: Some(identity),
            base_records: base_rows.len(),
            target_records: target_rows.len(),
            added: 0,
            removed: 0,
            changed: 0,
            unchanged: 0,
            missing_in_target: 0,
            unverified_additions: 0,
            added_ids: Vec::new(),
            removed_ids: Vec::new(),
            changed_ids: Vec::new(),
            missing_in_target_ids: Vec::new(),
            unverified_addition_ids: Vec::new(),
        };
    }

    let mut added_ids = Vec::new();
    let mut removed_ids = Vec::new();
    let mut changed_ids = Vec::new();
    let mut missing_in_target_ids = Vec::new();
    let mut unverified_addition_ids = Vec::new();
    let mut added = 0usize;
    let mut removed = 0usize;
    let mut changed = 0usize;
    let mut unchanged = 0usize;
    let mut missing = 0usize;
    let mut unverified = 0usize;

    let ids: BTreeSet<&String> = base_map.rows.keys().chain(target_map.rows.keys()).collect();
    for id in ids {
        match (base_map.rows.get(id), target_map.rows.get(id)) {
            (Some(base_hash), Some(target_hash)) => {
                if base_hash == target_hash {
                    unchanged += 1;
                } else {
                    changed += 1;
                    push_limited(&mut changed_ids, id);
                }
            }
            (Some(_), None) => {
                if target_complete {
                    removed += 1;
                    push_limited(&mut removed_ids, id);
                } else {
                    missing += 1;
                    push_limited(&mut missing_in_target_ids, id);
                }
            }
            (None, Some(_)) => {
                if base_complete {
                    added += 1;
                    push_limited(&mut added_ids, id);
                } else {
                    unverified += 1;
                    push_limited(&mut unverified_addition_ids, id);
                }
            }
            (None, None) => unreachable!("IDs come from at least one snapshot"),
        }
    }

    TableDiff {
        name: name.to_string(),
        status: "compared".to_string(),
        identity: Some(identity),
        base_records: base_rows.len(),
        target_records: target_rows.len(),
        added,
        removed,
        changed,
        unchanged,
        missing_in_target: missing,
        unverified_additions: unverified,
        added_ids,
        removed_ids,
        changed_ids,
        missing_in_target_ids,
        unverified_addition_ids,
    }
}

struct IdMap {
    rows: BTreeMap<String, String>,
    duplicates: usize,
    unkeyed_rows: usize,
}

fn id_map(rows: &[Value], identity: &str) -> IdMap {
    let mut map = BTreeMap::new();
    let mut duplicates = 0usize;
    let mut unkeyed_rows = 0usize;
    for row in rows {
        let Some(object) = row.as_object() else {
            unkeyed_rows += 1;
            continue;
        };
        let Some(value) = object.get(identity) else {
            unkeyed_rows += 1;
            continue;
        };
        let id = js_string(value);
        let hash = record_hash(row);
        if map.insert(id, hash).is_some() {
            duplicates += 1;
        }
    }
    IdMap {
        rows: map,
        duplicates,
        unkeyed_rows,
    }
}

fn identity_field(rows: &[Value]) -> Option<String> {
    for candidate in ID_CANDIDATES {
        if rows.iter().any(|row| {
            row.as_object()
                .is_some_and(|object| object.contains_key(candidate))
        }) {
            return Some(candidate.to_string());
        }
    }
    None
}

fn record_hash(row: &Value) -> String {
    hash_bytes(&canonical_bytes(row))
}

fn canonical_bytes(value: &Value) -> Vec<u8> {
    let canonical = canonical_value(value);
    serde_json::to_vec(&canonical).unwrap_or_else(|_| canonical.to_string().into_bytes())
}

fn canonical_value(value: &Value) -> Value {
    match value {
        Value::Array(values) => Value::Array(values.iter().map(canonical_value).collect()),
        Value::Object(object) => {
            let mut keys: Vec<&String> = object.keys().collect();
            keys.sort();
            let mut sorted = Map::new();
            for key in keys {
                sorted.insert(key.clone(), canonical_value(&object[key]));
            }
            Value::Object(sorted)
        }
        value => value.clone(),
    }
}

fn id_examples(rows: &[Value]) -> Vec<String> {
    rows.iter()
        .filter_map(|row| row.as_object())
        .filter_map(|object| {
            ID_CANDIDATES
                .iter()
                .find(|candidate| object.contains_key(**candidate))
                .and_then(|candidate| object.get(*candidate))
                .map(js_string)
        })
        .take(EXAMPLE_LIMIT)
        .collect()
}

fn push_limited(values: &mut Vec<String>, value: &str) {
    if values.len() < EXAMPLE_LIMIT {
        values.push(value.to_string());
    }
}

fn record_count(loaded: &LoadedTables) -> usize {
    loaded.tables.values().map(|table| table.rows.len()).sum()
}

fn finish(
    inputs: Vec<InputRecord>,
    outputs: Vec<ArtifactRecord>,
    summary: Value,
    errors: Vec<Issue>,
    warnings: Vec<Issue>,
) -> VersionDiffOutcome {
    VersionDiffOutcome {
        inputs,
        outputs,
        summary,
        errors,
        warnings,
    }
}

#[cfg(test)]
mod tests {
    use super::diff;
    use serde_json::Value;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn fixture_root() -> std::path::PathBuf {
        let suffix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system time must be after the Unix epoch")
            .as_nanos();
        std::env::temp_dir().join(format!(
            "zeroera-version-diff-{}-{suffix}",
            std::process::id()
        ))
    }

    fn setup() -> (std::path::PathBuf, std::path::PathBuf, std::path::PathBuf) {
        let root = fixture_root();
        let base = root.join("base");
        let target = root.join("target");
        fs::create_dir_all(&base).unwrap();
        fs::create_dir_all(&target).unwrap();

        fs::write(
            base.join("Hero.json"),
            br#"[{"ID":1,"Name":"A"},{"ID":2,"Name":"B"}]"#,
        )
        .unwrap();
        fs::write(
            target.join("Hero.json"),
            br#"[{"ID":1,"Name":"A2"},{"ID":3,"Name":"C"}]"#,
        )
        .unwrap();
        fs::write(base.join("OnlyBase.json"), br#"[{"ID":1}]"#).unwrap();
        fs::write(target.join("OnlyTarget.json"), br#"[{"ID":1}]"#).unwrap();
        fs::write(base.join("Empty.json"), b"[]").unwrap();
        fs::write(target.join("Empty.json"), b"[]").unwrap();
        fs::write(base.join("Stable.json"), br#"[{"ID":9,"Name":"same"}]"#).unwrap();
        fs::write(target.join("Stable.json"), br#"[{"ID":9,"Name":"same"}]"#).unwrap();
        fs::write(base.join("Dup.json"), br#"[{"ID":1},{"ID":1}]"#).unwrap();
        fs::write(target.join("Dup.json"), br#"[{"ID":1}]"#).unwrap();
        fs::write(base.join("Unkeyed.json"), br#"[{"Name":"x"}]"#).unwrap();
        fs::write(target.join("Unkeyed.json"), br#"[{"Name":"x"}]"#).unwrap();

        (root, base, target)
    }

    #[test]
    fn conservative_diff_never_calls_missing_records_removed_by_default() {
        let (root, base, target) = setup();
        let before = directory_snapshot(&root);
        let outcome = diff(&base, &target, false, false);
        let after = directory_snapshot(&root);

        assert_eq!(before, after, "version diff must not write");
        assert!(outcome.errors.is_empty(), "{:?}", outcome.errors);
        assert_eq!(outcome.summary["baseComplete"], false);
        assert_eq!(outcome.summary["targetComplete"], false);
        assert_eq!(outcome.summary["recordsChanged"], 1);
        assert_eq!(outcome.summary["recordsUnchanged"], 1);
        assert_eq!(outcome.summary["recordsRemoved"], 0);
        assert_eq!(outcome.summary["recordsMissingInTarget"], 2);
        assert_eq!(outcome.summary["recordsAdded"], 0);
        assert_eq!(outcome.summary["recordsUnverifiedAdditions"], 2);
        assert_eq!(outcome.summary["tablesIncomplete"], 1);
        assert_eq!(outcome.summary["tablesUnkeyed"], 1);
        assert_eq!(outcome.summary["tablesWithDuplicateIds"], 1);

        let hero = table(&outcome.summary, "Hero");
        assert_eq!(hero["status"], "compared");
        assert_eq!(hero["changed"], 1);
        assert_eq!(hero["changedIds"], serde_json::json!(["1"]));
        assert_eq!(hero["missingInTarget"], 1);
        assert_eq!(hero["missingInTargetIds"], serde_json::json!(["2"]));
        assert_eq!(hero["unverifiedAdditions"], 1);
        assert_eq!(hero["unverifiedAdditionIds"], serde_json::json!(["3"]));

        assert!(
            outcome
                .warnings
                .iter()
                .any(|warning| warning.code == "VERSION_TARGET_INCOMPLETE")
        );
        assert!(
            outcome
                .warnings
                .iter()
                .any(|warning| warning.code == "VERSION_BASE_INCOMPLETE")
        );

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn complete_snapshots_allow_added_and_removed_classification() {
        let (root, base, target) = setup();
        let outcome = diff(&base, &target, true, true);

        assert!(outcome.errors.is_empty(), "{:?}", outcome.errors);
        assert_eq!(outcome.summary["baseComplete"], true);
        assert_eq!(outcome.summary["targetComplete"], true);
        assert_eq!(outcome.summary["recordsRemoved"], 2);
        assert_eq!(outcome.summary["recordsMissingInTarget"], 0);
        assert_eq!(outcome.summary["recordsAdded"], 2);
        assert_eq!(outcome.summary["recordsUnverifiedAdditions"], 0);
        assert_eq!(outcome.summary["tablesRemoved"], 1);
        assert_eq!(outcome.summary["tablesAdded"], 1);
        assert_eq!(outcome.summary["tablesIncomplete"], 0);

        assert_eq!(
            table(&outcome.summary, "OnlyBase")["status"],
            "removedTable"
        );
        assert_eq!(
            table(&outcome.summary, "OnlyTarget")["status"],
            "addedTable"
        );

        fs::remove_dir_all(root).unwrap();
    }

    fn table<'a>(summary: &'a Value, name: &str) -> &'a Value {
        summary["diff"]
            .as_array()
            .unwrap()
            .iter()
            .find(|table| table["name"] == name)
            .unwrap()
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
