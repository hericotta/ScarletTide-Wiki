use crate::contract::{ArtifactRecord, InputRecord, Issue};
use crate::js::js_string;
use crate::schema_detect;
use crate::source_tables::{self, LoadedTables, SOURCE_TABLES_DIR};
use serde::Serialize;
use serde_json::{Value, json};
use std::collections::HashSet;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RelationExample {
    pub source_id: Option<String>,
    pub row: usize,
    pub field: String,
    pub value: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RelationResult {
    pub name: String,
    pub source_table: String,
    pub source_fields: Vec<String>,
    pub target_table: String,
    pub target_field: String,
    pub checked: usize,
    pub unresolved: usize,
    pub examples: Vec<RelationExample>,
}

#[derive(Debug, Clone)]
pub struct ValidateOutcome {
    pub inputs: Vec<InputRecord>,
    pub outputs: Vec<ArtifactRecord>,
    pub summary: Value,
    pub errors: Vec<Issue>,
    pub warnings: Vec<Issue>,
}

struct RelationSpec {
    name: &'static str,
    source_table: &'static str,
    source_fields: &'static [&'static str],
    target_table: &'static str,
    target_field: &'static str,
}

const RELATIONS: &[RelationSpec] = &[
    RelationSpec {
        name: "stage-monster-preview",
        source_table: "Stage",
        source_fields: &["MonsterPreview"],
        target_table: "Monster",
        target_field: "ID",
    },
    RelationSpec {
        name: "hero-star-skill",
        source_table: "HeroStar",
        source_fields: &["SkillID1", "SkillID2", "SkillID3"],
        target_table: "Skill",
        target_field: "DataName",
    },
    RelationSpec {
        name: "hero-star-hero",
        source_table: "HeroStar",
        source_fields: &["HeroID"],
        target_table: "Hero",
        target_field: "ID",
    },
    RelationSpec {
        name: "hero-level-hero",
        source_table: "HeroLevel",
        source_fields: &["HeroID"],
        target_table: "Hero",
        target_field: "ID",
    },
    RelationSpec {
        name: "hero-break-hero",
        source_table: "HeroBreak",
        source_fields: &["HeroID"],
        target_table: "Hero",
        target_field: "ID",
    },
    RelationSpec {
        name: "hero-talent-hero",
        source_table: "HeroTalentNode",
        source_fields: &["HeroID"],
        target_table: "Hero",
        target_field: "ID",
    },
    RelationSpec {
        name: "voice-hero",
        source_table: "Voice",
        source_fields: &["HeroID"],
        target_table: "Hero",
        target_field: "ID",
    },
    RelationSpec {
        name: "crew-topic-heroes",
        source_table: "CrewTopic",
        source_fields: &["Heroes"],
        target_table: "Hero",
        target_field: "ID",
    },
    RelationSpec {
        name: "subcard-hero",
        source_table: "SubCard",
        source_fields: &["HeroID"],
        target_table: "Hero",
        target_field: "ID",
    },
    RelationSpec {
        name: "equip-suit",
        source_table: "Equip",
        source_fields: &["Suit"],
        target_table: "EquipSuit",
        target_field: "ID",
    },
    RelationSpec {
        name: "drop-pool",
        source_table: "Drop",
        source_fields: &["DropPoolIds"],
        target_table: "DropPool",
        target_field: "ID",
    },
    RelationSpec {
        name: "stage-drop",
        source_table: "Stage",
        source_fields: &["DropID"],
        target_table: "Drop",
        target_field: "ID",
    },
    RelationSpec {
        name: "monster-unit",
        source_table: "Monster",
        source_fields: &["UnitID"],
        target_table: "Unit",
        target_field: "ID",
    },
    RelationSpec {
        name: "monster-skill",
        source_table: "Monster",
        source_fields: &["Skills"],
        target_table: "MonsterSkill",
        target_field: "ID",
    },
    RelationSpec {
        name: "monster-growth-curve",
        source_table: "Monster",
        source_fields: &["GrowthCurve"],
        target_table: "GrowthCurve",
        target_field: "ID",
    },
    RelationSpec {
        name: "monster-level-monster",
        source_table: "MonsterLevel",
        source_fields: &["MonsterID"],
        target_table: "Monster",
        target_field: "ID",
    },
    RelationSpec {
        name: "monster-growth-monster",
        source_table: "MonsterGrowth",
        source_fields: &["CurveID"],
        target_table: "GrowthCurve",
        target_field: "ID",
    },
];

/// Runs structural checks and explicit referential checks over the immutable
/// source tables. Missing tables or fields are reported, never guessed around.
pub fn validate(root: &std::path::Path) -> ValidateOutcome {
    let structural = schema_detect::detect(root);
    let loaded = source_tables::load(root);
    let structural_errors = structural.errors.len();
    let structural_warnings = structural.warnings.len();

    let mut inputs = structural.inputs;
    let mut outputs = structural.outputs;
    let mut errors = structural.errors;
    let mut warnings = structural.warnings;
    if errors.is_empty() {
        errors.extend(loaded.errors.iter().cloned());
    }

    let mut relations = Vec::new();
    let mut relations_checked = 0usize;
    let mut relations_unresolved = 0usize;
    let mut relations_skipped = 0usize;

    if errors.is_empty() {
        for spec in RELATIONS {
            let Some(result) = check_relation(spec, &loaded, &mut warnings) else {
                relations_skipped += 1;
                continue;
            };
            relations_checked += result.checked;
            relations_unresolved += result.unresolved;
            if result.unresolved > 0 {
                warnings.push(
                    Issue::warning(
                        "VALIDATE_UNRESOLVED_REFERENCE",
                        format!(
                            "{}: {} of {} reference(s) from {}.{} do not resolve in {}.{}.",
                            result.name,
                            result.unresolved,
                            result.checked,
                            result.source_table,
                            result.source_fields.join("/"),
                            result.target_table,
                            result.target_field
                        ),
                    )
                    .with_details(json!({
                        "relation": result.name,
                        "sourceTable": result.source_table,
                        "sourceFields": result.source_fields,
                        "targetTable": result.target_table,
                        "targetField": result.target_field,
                        "checked": result.checked,
                        "unresolved": result.unresolved,
                        "examples": result.examples
                    })),
                );
            }
            relations.push(result);
        }
    }

    let total_bytes = loaded.tables.values().map(|table| table.bytes).sum::<u64>();
    let records = loaded
        .tables
        .values()
        .map(|table| table.rows.len())
        .sum::<usize>();
    let empty_tables: Vec<String> = loaded
        .tables
        .iter()
        .filter(|(_, table)| table.rows.is_empty())
        .map(|(name, _)| name.clone())
        .collect();
    let summary = json!({
        "directory": SOURCE_TABLES_DIR,
        "tables": loaded.tables.len(),
        "records": records,
        "totalBytes": total_bytes,
        "emptyTables": empty_tables,
        "structuralErrors": structural_errors,
        "structuralWarnings": structural_warnings,
        "relationsChecked": relations_checked,
        "relationsUnresolved": relations_unresolved,
        "relationsSkipped": relations_skipped,
        "relations": relations,
        "errors": errors.len(),
        "warnings": warnings.len()
    });

    inputs.sort_by(|left, right| left.path.cmp(&right.path));
    outputs.sort_by(|left, right| left.path.cmp(&right.path));

    ValidateOutcome {
        inputs,
        outputs,
        summary,
        errors,
        warnings,
    }
}

fn check_relation(
    spec: &RelationSpec,
    loaded: &LoadedTables,
    warnings: &mut Vec<Issue>,
) -> Option<RelationResult> {
    let source = loaded.tables.get(spec.source_table)?;
    let target = loaded.tables.get(spec.target_table)?;
    let target_values: HashSet<String> = target
        .rows
        .iter()
        .filter_map(|row| row.as_object())
        .filter_map(|object| object.get(spec.target_field))
        .map(js_string)
        .collect();

    if target_values.is_empty() && !target.rows.is_empty() {
        warnings.push(
            Issue::warning(
                "VALIDATE_TARGET_FIELD_MISSING",
                format!(
                    "Relation {} cannot be checked because {}.{} is absent from every target row.",
                    spec.name, spec.target_table, spec.target_field
                ),
            )
            .with_path(target.display_path()),
        );
    }

    let mut checked = 0usize;
    let mut unresolved = 0usize;
    let mut examples = Vec::new();

    for (row_index, row) in source.rows.iter().enumerate() {
        let Some(object) = row.as_object() else {
            continue;
        };
        let source_id = object.get("ID").map(js_string);
        for field in spec.source_fields {
            let Some(value) = object.get(*field) else {
                continue;
            };
            for reference in relation_values(value) {
                if is_missing_reference(&reference) {
                    continue;
                }
                checked += 1;
                let key = js_string(&reference);
                if target_values.contains(&key) {
                    continue;
                }
                unresolved += 1;
                if examples.len() < 10 {
                    examples.push(RelationExample {
                        source_id: source_id.clone(),
                        row: row_index,
                        field: (*field).to_string(),
                        value: key,
                    });
                }
            }
        }
    }

    Some(RelationResult {
        name: spec.name.to_string(),
        source_table: spec.source_table.to_string(),
        source_fields: spec
            .source_fields
            .iter()
            .map(|field| (*field).to_string())
            .collect(),
        target_table: spec.target_table.to_string(),
        target_field: spec.target_field.to_string(),
        checked,
        unresolved,
        examples,
    })
}

fn relation_values(value: &Value) -> Vec<Value> {
    match value {
        Value::Array(values) => values.clone(),
        value => vec![value.clone()],
    }
}

fn is_missing_reference(value: &Value) -> bool {
    match value {
        Value::Null => true,
        Value::String(value) => value.trim().is_empty() || value.trim() == "0",
        Value::Number(value) => value.as_f64() == Some(0.0),
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::validate;
    use crate::source_tables::SOURCE_TABLES_DIR;
    use serde_json::json;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn fixture_root() -> std::path::PathBuf {
        let suffix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system time must be after the Unix epoch")
            .as_nanos();
        std::env::temp_dir().join(format!(
            "zeroera-source-validate-{}-{suffix}",
            std::process::id()
        ))
    }

    fn write_table(directory: &std::path::Path, name: &str, body: &str) {
        fs::write(directory.join(format!("{name}.json")), body).unwrap();
    }

    #[test]
    fn validates_structural_and_referential_integrity_without_writes() {
        let root = fixture_root();
        let directory = root.join(SOURCE_TABLES_DIR);
        fs::create_dir_all(&directory).unwrap();

        write_table(&directory, "Hero", r#"[{"ID":1},{"ID":2}]"#);
        write_table(&directory, "Skill", r#"[{"ID":10,"DataName":"one"}]"#);
        write_table(
            &directory,
            "HeroStar",
            r#"[{"ID":1,"HeroID":1,"SkillID1":"one"},{"ID":2,"HeroID":2,"SkillID1":"missing"}]"#,
        );
        write_table(
            &directory,
            "HeroLevel",
            r#"[{"ID":1,"HeroID":1},{"ID":2,"HeroID":2}]"#,
        );
        write_table(
            &directory,
            "HeroBreak",
            r#"[{"ID":1,"HeroID":1},{"ID":2,"HeroID":2}]"#,
        );
        write_table(
            &directory,
            "HeroTalentNode",
            r#"[{"ID":1,"HeroID":1},{"ID":2,"HeroID":2}]"#,
        );
        write_table(
            &directory,
            "Voice",
            r#"[{"ID":1,"HeroID":1},{"ID":2,"HeroID":2}]"#,
        );
        write_table(&directory, "CrewTopic", r#"[{"ID":1,"Heroes":[1,2]}]"#);
        write_table(
            &directory,
            "SubCard",
            r#"[{"ID":1,"HeroID":1},{"ID":2,"HeroID":2}]"#,
        );
        write_table(&directory, "EquipSuit", r#"[{"ID":1}]"#);
        write_table(
            &directory,
            "Equip",
            r#"[{"ID":1,"Suit":1},{"ID":2,"Suit":99}]"#,
        );
        write_table(&directory, "DropPool", r#"[{"ID":1}]"#);
        write_table(&directory, "Drop", r#"[{"ID":1,"DropPoolIds":[1,99]}]"#);
        write_table(
            &directory,
            "Stage",
            r#"[{"ID":1,"DropID":1,"MonsterPreview":[1,99]}]"#,
        );
        write_table(&directory, "Unit", r#"[{"ID":1}]"#);
        write_table(&directory, "MonsterSkill", r#"[{"ID":1}]"#);
        write_table(&directory, "GrowthCurve", r#"[{"ID":1}]"#);
        write_table(
            &directory,
            "Monster",
            r#"[{"ID":1,"UnitID":1,"Skills":[1],"GrowthCurve":1}]"#,
        );
        write_table(&directory, "MonsterLevel", r#"[{"ID":1,"MonsterID":1}]"#);
        write_table(&directory, "MonsterGrowth", r#"[{"ID":1,"CurveID":1}]"#);

        let before = directory_snapshot(&root);
        let outcome = validate(&root);
        let after = directory_snapshot(&root);

        assert_eq!(before, after, "validation must not write to the root");
        assert!(outcome.errors.is_empty(), "{:?}", outcome.errors);
        assert_eq!(outcome.summary["tables"], 20);
        assert_eq!(outcome.summary["records"], 28);
        assert_eq!(outcome.summary["relationsChecked"], 28);
        assert_eq!(outcome.summary["relationsUnresolved"], 4);
        assert_eq!(outcome.summary["relationsSkipped"], 0);

        let relation = |name: &str| {
            outcome.summary["relations"]
                .as_array()
                .unwrap()
                .iter()
                .find(|relation| relation["name"] == name)
                .unwrap()
        };
        assert_eq!(relation("hero-star-skill")["unresolved"], 1);
        assert_eq!(relation("equip-suit")["unresolved"], 1);
        assert_eq!(relation("drop-pool")["unresolved"], 1);
        assert_eq!(relation("stage-monster-preview")["unresolved"], 1);
        assert_eq!(
            relation("stage-monster-preview")["examples"],
            json!([{"sourceId":"1","row":0,"field":"MonsterPreview","value":"99"}])
        );
        assert!(
            outcome
                .warnings
                .iter()
                .any(|warning| warning.code == "VALIDATE_UNRESOLVED_REFERENCE")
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
