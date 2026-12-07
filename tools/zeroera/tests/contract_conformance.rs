use jsonschema::Registry;
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

const ENVELOPE_SCHEMA: &str = include_str!("../../../contracts/v1/operation-envelope.schema.json");
const SOURCE_VERIFY_SCHEMA: &str = include_str!("../../../contracts/v1/source-verify.schema.json");
const INVENTORY_SCHEMA: &str = include_str!("../../../contracts/v1/inventory.schema.json");
const SCHEMA_DETECT_SCHEMA: &str = include_str!("../../../contracts/v1/schema-detect.schema.json");

const ENVELOPE_URN: &str = "urn:zeroera:contract:v1:operation-envelope";
const SOURCE_VERIFY_URN: &str = "urn:zeroera:contract:v1:source-verify";
const INVENTORY_URN: &str = "urn:zeroera:contract:v1:inventory";
const SCHEMA_DETECT_URN: &str = "urn:zeroera:contract:v1:schema-detect";

#[test]
fn published_schemas_are_valid_json_schema_documents() {
    for schema in [
        ENVELOPE_SCHEMA,
        SOURCE_VERIFY_SCHEMA,
        INVENTORY_SCHEMA,
        SCHEMA_DETECT_SCHEMA,
    ] {
        let value: Value = serde_json::from_str(schema).expect("schema must be valid JSON");
        jsonschema::meta::validate(&value).expect("schema must pass JSON Schema meta-validation");
    }
}

#[test]
fn source_verify_envelopes_conform_to_the_published_contract() {
    let root = fixture_root("source");
    fs::create_dir_all(root.join("data/source")).unwrap();
    fs::create_dir_all(root.join("data/secondary")).unwrap();
    fs::write(root.join("data/source/hello.txt"), b"hello\n").unwrap();
    fs::write(root.join("data/secondary/world.txt"), b"world\n").unwrap();
    let source_hash = hash_bytes(b"hello\n");
    let secondary_hash = hash_bytes(b"world\n");
    fs::write(
        root.join("data/source/SHA256SUMS"),
        format!("{source_hash}  data/source/hello.txt\n"),
    )
    .unwrap();
    fs::write(
        root.join("data/secondary/SHA256SUMS"),
        format!("{secondary_hash}  world.txt\n"),
    )
    .unwrap();

    let envelope = run_cli(&root, &["source", "verify"]);
    validate_operation(SOURCE_VERIFY_URN, &envelope);
    assert_eq!(envelope["operation"], "source.verify");
    assert_eq!(envelope["status"], "ok");
    assert_eq!(envelope["exitCode"], 0);
    assert_eq!(envelope["summary"]["verified"], 2);

    fs::remove_dir_all(root).unwrap();
}

#[test]
fn failed_source_verify_envelopes_conform_to_the_published_contract() {
    let root = fixture_root("source-failed");
    fs::create_dir_all(root.join("data/source")).unwrap();
    fs::create_dir_all(root.join("data/secondary")).unwrap();

    let envelope = run_cli(&root, &["source", "verify"]);
    validate_operation(SOURCE_VERIFY_URN, &envelope);
    assert_eq!(envelope["operation"], "source.verify");
    assert_eq!(envelope["status"], "failed");
    assert_eq!(envelope["exitCode"], 1);
    assert_eq!(envelope["errors"][0]["code"], "SOURCE_MANIFEST_MISSING");

    fs::remove_dir_all(root).unwrap();
}

#[test]
fn inventory_envelopes_conform_to_the_published_contract() {
    let root = fixture_root("inventory");
    let tables = root.join("data/source/game-tables/ScarletTide-ZeroEra-GameTables");
    fs::create_dir_all(&tables).unwrap();
    fs::create_dir_all(root.join("data/normalized")).unwrap();
    fs::write(
        tables.join("Alpha.json"),
        br#"[{"ID":1,"Name":"one"},{"ID":2,"Name":"two"}]"#,
    )
    .unwrap();
    fs::write(tables.join("Empty.json"), b"[]").unwrap();
    fs::write(
        root.join("data/normalized/array.json"),
        br#"[{"id":1},{"id":2}]"#,
    )
    .unwrap();
    fs::write(
        root.join("data/normalized/object.json"),
        br#"{"one":1,"two":2}"#,
    )
    .unwrap();

    let envelope = run_cli(&root, &["inventory"]);
    validate_operation(INVENTORY_URN, &envelope);
    assert_eq!(envelope["operation"], "inventory");
    assert_eq!(envelope["exitCode"], 0);
    assert_eq!(envelope["summary"]["source"]["tables"], 2);
    assert_eq!(envelope["summary"]["normalized"]["files"], 2);
    assert_eq!(envelope["warnings"][0]["code"], "EMPTY_SOURCE_TABLE");

    fs::remove_dir_all(root).unwrap();
}

#[test]
fn repository_inventory_envelope_conforms_to_the_published_contract() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let envelope = run_cli(&root, &["inventory"]);
    validate_operation(INVENTORY_URN, &envelope);
    assert_eq!(envelope["operation"], "inventory");
    assert!(
        envelope["summary"]["source"]["tables"]
            .as_u64()
            .is_some_and(|tables| tables > 0),
        "the repository fixture must contain source tables"
    );
}

#[test]
fn schema_detect_envelopes_conform_to_the_published_contract() {
    let root = fixture_root("schema-detect");
    let tables = root.join("data/source/game-tables/ScarletTide-ZeroEra-GameTables");
    fs::create_dir_all(&tables).unwrap();
    fs::write(
        tables.join("Alpha.json"),
        br#"[{"ID":1,"Name":"one","Meta":{"Rank":1}},{"ID":2,"Name":null}]"#,
    )
    .unwrap();
    fs::write(tables.join("Empty.json"), b"[]").unwrap();

    let envelope = run_cli(&root, &["schema", "detect"]);
    validate_operation(SCHEMA_DETECT_URN, &envelope);
    assert_eq!(envelope["operation"], "schema.detect");
    assert_eq!(envelope["exitCode"], 0);
    assert_eq!(envelope["summary"]["tables"], 2);
    assert_eq!(envelope["summary"]["fieldEntries"], 3);
    assert_eq!(
        envelope["summary"]["emptyTables"],
        serde_json::json!(["Empty"])
    );
    assert_eq!(envelope["summary"]["tableIndex"][0]["idUnique"], true);
    let meta = envelope["summary"]["tableIndex"][0]["fieldIndex"]
        .as_array()
        .unwrap()
        .iter()
        .find(|field| field["name"] == "Meta")
        .unwrap();
    assert_eq!(meta["objectKeys"], serde_json::json!(["Rank"]));
    assert_eq!(envelope["warnings"][0]["code"], "EMPTY_SOURCE_TABLE");

    fs::remove_dir_all(root).unwrap();
}

#[test]
fn repository_schema_detect_envelope_conforms_to_the_published_contract() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let envelope = run_cli(&root, &["schema", "detect"]);
    validate_operation(SCHEMA_DETECT_URN, &envelope);
    assert_eq!(envelope["operation"], "schema.detect");
    assert!(
        envelope["summary"]["tables"]
            .as_u64()
            .is_some_and(|tables| tables > 0),
        "the repository fixture must contain source tables"
    );
    assert!(
        envelope["summary"]["uniqueFieldNames"]
            .as_u64()
            .is_some_and(|fields| fields > 0),
        "the repository fixture must contain source fields"
    );
}

#[test]
fn contract_validator_rejects_nonconforming_envelopes() {
    let root = fixture_root("negative");
    fs::create_dir_all(root.join("data/source")).unwrap();
    fs::create_dir_all(root.join("data/secondary")).unwrap();
    fs::write(root.join("data/source/hello.txt"), b"hello\n").unwrap();
    fs::write(root.join("data/secondary/world.txt"), b"world\n").unwrap();
    let source_hash = hash_bytes(b"hello\n");
    let secondary_hash = hash_bytes(b"world\n");
    fs::write(
        root.join("data/source/SHA256SUMS"),
        format!("{source_hash}  data/source/hello.txt\n"),
    )
    .unwrap();
    fs::write(
        root.join("data/secondary/SHA256SUMS"),
        format!("{secondary_hash}  world.txt\n"),
    )
    .unwrap();

    let envelope = run_cli(&root, &["source", "verify"]);
    assert!(operation_error(SOURCE_VERIFY_URN, &envelope).is_none());

    let mut missing_operation = envelope.clone();
    missing_operation
        .as_object_mut()
        .unwrap()
        .remove("operation");
    assert!(
        operation_error(SOURCE_VERIFY_URN, &missing_operation).is_some(),
        "the validator must reject a missing required envelope field"
    );

    let mut wrong_operation = envelope.clone();
    wrong_operation["operation"] = serde_json::json!("inventory");
    assert!(
        operation_error(SOURCE_VERIFY_URN, &wrong_operation).is_some(),
        "the validator must enforce the operation-specific operation const"
    );

    let mut missing_summary_field = envelope.clone();
    missing_summary_field["summary"]
        .as_object_mut()
        .unwrap()
        .remove("verified");
    assert!(
        operation_error(SOURCE_VERIFY_URN, &missing_summary_field).is_some(),
        "the validator must enforce operation-specific summary fields"
    );

    fs::remove_dir_all(root).unwrap();
}

fn validate_operation(schema_urn: &str, envelope: &Value) {
    if let Some(error) = operation_error(schema_urn, envelope) {
        panic!("operation envelope failed {schema_urn}: {error}");
    }
}

fn operation_error(schema_urn: &str, envelope: &Value) -> Option<String> {
    let envelope_schema: Value = serde_json::from_str(ENVELOPE_SCHEMA).unwrap();
    let source_schema: Value = serde_json::from_str(SOURCE_VERIFY_SCHEMA).unwrap();
    let inventory_schema: Value = serde_json::from_str(INVENTORY_SCHEMA).unwrap();
    let schema_detect_schema: Value = serde_json::from_str(SCHEMA_DETECT_SCHEMA).unwrap();

    jsonschema::meta::validate(&envelope_schema).unwrap();
    jsonschema::meta::validate(&source_schema).unwrap();
    jsonschema::meta::validate(&inventory_schema).unwrap();
    jsonschema::meta::validate(&schema_detect_schema).unwrap();

    let registry = Registry::new()
        .add(ENVELOPE_URN, envelope_schema)
        .unwrap()
        .add(SOURCE_VERIFY_URN, source_schema)
        .unwrap()
        .add(INVENTORY_URN, inventory_schema)
        .unwrap()
        .add(SCHEMA_DETECT_URN, schema_detect_schema)
        .unwrap()
        .prepare()
        .unwrap();

    let schema = match schema_urn {
        SOURCE_VERIFY_URN => serde_json::from_str::<Value>(SOURCE_VERIFY_SCHEMA).unwrap(),
        INVENTORY_URN => serde_json::from_str::<Value>(INVENTORY_SCHEMA).unwrap(),
        SCHEMA_DETECT_URN => serde_json::from_str::<Value>(SCHEMA_DETECT_SCHEMA).unwrap(),
        _ => return Some(format!("unsupported schema URN {schema_urn}")),
    };

    let validator = jsonschema::options()
        .with_registry(&registry)
        .offline()
        .build(&schema)
        .expect("validator must compile with the published schema registry");

    validator
        .validate(envelope)
        .err()
        .map(|error| error.to_string())
}

fn run_cli(root: &Path, args: &[&str]) -> Value {
    let output = Command::new(env!("CARGO_BIN_EXE_zeroera"))
        .args(args)
        .arg("--root")
        .arg(root)
        .output()
        .expect("the zeroera binary must run");

    let value: Value = serde_json::from_slice(&output.stdout).unwrap_or_else(|error| {
        panic!(
            "CLI did not emit JSON (status {:?}): {error}\nstderr: {}",
            output.status,
            String::from_utf8_lossy(&output.stderr)
        )
    });
    if !output.stderr.is_empty() {
        eprintln!("{}", String::from_utf8_lossy(&output.stderr));
    }
    value
}

fn fixture_root(label: &str) -> PathBuf {
    let suffix = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("system time must be after the Unix epoch")
        .as_nanos();
    std::env::temp_dir().join(format!(
        "zeroera-contract-{label}-{}-{suffix}",
        std::process::id()
    ))
}

fn hash_bytes(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}
