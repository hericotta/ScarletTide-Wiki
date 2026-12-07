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
const SOURCE_VALIDATE_SCHEMA: &str =
    include_str!("../../../contracts/v1/source-validate.schema.json");
const NORMALIZE_TABLES_SCHEMA: &str =
    include_str!("../../../contracts/v1/normalize-tables.schema.json");
const VERSION_DIFF_SCHEMA: &str = include_str!("../../../contracts/v1/version-diff.schema.json");
const ASSETS_INVENTORY_SCHEMA: &str =
    include_str!("../../../contracts/v1/assets-inventory.schema.json");
const LOCALIZATION_AUDIT_SCHEMA: &str =
    include_str!("../../../contracts/v1/localization-audit.schema.json");

const ENVELOPE_URN: &str = "urn:zeroera:contract:v1:operation-envelope";
const SOURCE_VERIFY_URN: &str = "urn:zeroera:contract:v1:source-verify";
const INVENTORY_URN: &str = "urn:zeroera:contract:v1:inventory";
const SCHEMA_DETECT_URN: &str = "urn:zeroera:contract:v1:schema-detect";
const SOURCE_VALIDATE_URN: &str = "urn:zeroera:contract:v1:source-validate";
const NORMALIZE_TABLES_URN: &str = "urn:zeroera:contract:v1:normalize-tables";
const VERSION_DIFF_URN: &str = "urn:zeroera:contract:v1:version-diff";
const ASSETS_INVENTORY_URN: &str = "urn:zeroera:contract:v1:assets-inventory";
const LOCALIZATION_AUDIT_URN: &str = "urn:zeroera:contract:v1:localization-audit";

#[test]
fn published_schemas_are_valid_json_schema_documents() {
    for schema in [
        ENVELOPE_SCHEMA,
        SOURCE_VERIFY_SCHEMA,
        INVENTORY_SCHEMA,
        SCHEMA_DETECT_SCHEMA,
        SOURCE_VALIDATE_SCHEMA,
        NORMALIZE_TABLES_SCHEMA,
        VERSION_DIFF_SCHEMA,
        ASSETS_INVENTORY_SCHEMA,
        LOCALIZATION_AUDIT_SCHEMA,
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
fn source_validate_envelopes_conform_to_the_published_contract() {
    let root = fixture_root("source-validate");
    let tables = root.join("data/source/game-tables/ScarletTide-ZeroEra-GameTables");
    fs::create_dir_all(&tables).unwrap();
    fs::write(tables.join("Alpha.json"), br#"[{"ID":1}]"#).unwrap();
    fs::write(tables.join("Empty.json"), b"[]").unwrap();

    let envelope = run_cli(&root, &["source", "validate"]);
    validate_operation(SOURCE_VALIDATE_URN, &envelope);
    assert_eq!(envelope["operation"], "source.validate");
    assert_eq!(envelope["summary"]["tables"], 2);
    assert_eq!(envelope["summary"]["records"], 1);
    assert_eq!(
        envelope["summary"]["emptyTables"],
        serde_json::json!(["Empty"])
    );
    assert_eq!(envelope["summary"]["relationsSkipped"], 17);
    assert_eq!(envelope["summary"]["relationsChecked"], 0);
    assert_eq!(envelope["summary"]["relationsUnresolved"], 0);

    fs::remove_dir_all(root).unwrap();
}

#[test]
fn repository_source_validate_envelope_conforms_to_the_published_contract() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let envelope = run_cli(&root, &["source", "validate"]);
    validate_operation(SOURCE_VALIDATE_URN, &envelope);
    assert_eq!(envelope["operation"], "source.validate");
    assert_eq!(envelope["errors"], serde_json::json!([]));
    assert!(
        envelope["summary"]["relationsChecked"]
            .as_u64()
            .is_some_and(|checked| checked > 0),
        "the repository fixture must exercise referential checks"
    );
    assert!(
        envelope["summary"]["relationsUnresolved"]
            .as_u64()
            .is_some_and(|unresolved| unresolved >= 9),
        "the repository fixture must report the known unresolved source references"
    );
}

#[test]
fn normalize_tables_envelopes_conform_to_the_published_contract() {
    let root = fixture_root("normalize");
    let tables = root.join("data/source/game-tables/ScarletTide-ZeroEra-GameTables");
    fs::create_dir_all(&tables).unwrap();
    fs::write(
        tables.join("Alpha.json"),
        br#"[{"ID":1,"Unknown":{"Nested":true}},{"ID":2}]"#,
    )
    .unwrap();
    fs::write(tables.join("Empty.json"), b"[]").unwrap();
    let out = root.join("staged-output");

    let envelope = run_cli(
        &root,
        &[
            "normalize",
            "tables",
            "--out",
            out.to_str().expect("fixture path must be UTF-8"),
        ],
    );
    validate_operation(NORMALIZE_TABLES_URN, &envelope);
    assert_eq!(envelope["operation"], "normalize.tables");
    assert_eq!(envelope["summary"]["mode"], "write");
    assert_eq!(envelope["summary"]["written"], true);
    assert_eq!(envelope["summary"]["tables"], 2);
    assert_eq!(envelope["summary"]["records"], 2);
    assert_eq!(envelope["summary"]["files"].as_array().unwrap().len(), 2);
    assert_eq!(envelope["outputs"].as_array().unwrap().len(), 3);
    assert!(out.join("Alpha.json").is_file());
    assert!(out.join("Empty.json").is_file());
    assert!(out.join("normalization-manifest.json").is_file());

    let dry_run = run_cli(&root, &["normalize", "tables"]);
    validate_operation(NORMALIZE_TABLES_URN, &dry_run);
    assert_eq!(dry_run["summary"]["mode"], "dry-run");
    assert_eq!(dry_run["summary"]["written"], false);
    assert_eq!(dry_run["summary"]["out"], Value::Null);
    assert_eq!(dry_run["outputs"], serde_json::json!([]));

    fs::remove_dir_all(root).unwrap();
}

#[test]
fn repository_normalize_tables_dry_run_conforms_to_the_published_contract() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let envelope = run_cli(&root, &["normalize", "tables"]);
    validate_operation(NORMALIZE_TABLES_URN, &envelope);
    assert_eq!(envelope["operation"], "normalize.tables");
    assert_eq!(envelope["summary"]["mode"], "dry-run");
    assert_eq!(envelope["summary"]["written"], false);
    assert_eq!(envelope["summary"]["tables"], 156);
    assert_eq!(envelope["summary"]["records"], 14_286);
    assert!(
        envelope["summary"]["normalizedBytes"]
            .as_u64()
            .is_some_and(|bytes| bytes > 0)
    );
    assert_eq!(envelope["outputs"], serde_json::json!([]));
}

#[test]
fn version_diff_envelopes_conform_to_the_published_contract() {
    let root = fixture_root("version-diff");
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
        br#"[{"ID":1,"Name":"B"},{"ID":3,"Name":"C"}]"#,
    )
    .unwrap();

    let base_arg = base.to_str().expect("fixture path must be UTF-8");
    let target_arg = target.to_str().expect("fixture path must be UTF-8");
    let envelope = run_cli_raw(&[
        "version", "diff", "--base", base_arg, "--target", target_arg,
    ]);
    validate_operation(VERSION_DIFF_URN, &envelope);
    assert_eq!(envelope["operation"], "version.diff");
    assert_eq!(envelope["summary"]["baseComplete"], false);
    assert_eq!(envelope["summary"]["targetComplete"], false);
    assert_eq!(envelope["summary"]["recordsChanged"], 1);
    assert_eq!(envelope["summary"]["recordsRemoved"], 0);
    assert_eq!(envelope["summary"]["recordsMissingInTarget"], 1);
    assert_eq!(envelope["summary"]["recordsAdded"], 0);
    assert_eq!(envelope["summary"]["recordsUnverifiedAdditions"], 1);
    assert_eq!(envelope["summary"]["diff"][0]["status"], "compared");

    let complete = run_cli_raw(&[
        "version",
        "diff",
        "--base",
        base_arg,
        "--target",
        target_arg,
        "--base-complete",
        "--target-complete",
    ]);
    validate_operation(VERSION_DIFF_URN, &complete);
    assert_eq!(complete["summary"]["recordsRemoved"], 1);
    assert_eq!(complete["summary"]["recordsAdded"], 1);
    assert_eq!(complete["summary"]["recordsMissingInTarget"], 0);
    assert_eq!(complete["summary"]["recordsUnverifiedAdditions"], 0);

    fs::remove_dir_all(root).unwrap();
}

#[test]
fn repository_version_diff_envelope_conforms_to_the_published_contract() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let root_arg = root.to_str().expect("repository path must be UTF-8");
    let envelope = run_cli_raw(&["version", "diff", "--base", root_arg, "--target", root_arg]);
    validate_operation(VERSION_DIFF_URN, &envelope);
    assert_eq!(envelope["operation"], "version.diff");
    assert_eq!(envelope["summary"]["baseTables"], 156);
    assert_eq!(envelope["summary"]["targetTables"], 156);
    assert_eq!(envelope["summary"]["recordsChanged"], 0);
    assert_eq!(envelope["summary"]["recordsUnchanged"], 14_286);
    assert_eq!(envelope["summary"]["tablesIncomplete"], 0);
}

#[test]
fn repository_assets_inventory_envelope_conforms_to_the_published_contract() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let envelope = run_cli(
        &root,
        &[
            "assets",
            "inventory",
            "--manifest",
            "docs/asset-manifest.json",
        ],
    );
    validate_operation(ASSETS_INVENTORY_URN, &envelope);
    assert_eq!(envelope["operation"], "assets.inventory");
    assert_eq!(envelope["errors"], serde_json::json!([]));
    assert_eq!(envelope["summary"]["files"], 36);
    assert_eq!(envelope["summary"]["animations"], 16);
    assert_eq!(envelope["summary"]["infiniteAnimations"], 16);
    assert_eq!(envelope["summary"]["vectors"], 1);
    assert_eq!(envelope["summary"]["invalid"], 0);
    assert_eq!(envelope["summary"]["manifestEntries"], 36);
    assert_eq!(envelope["summary"]["manifestMissingPaths"], 0);
    assert_eq!(envelope["summary"]["manifestHashMismatches"], 0);
    assert_eq!(envelope["summary"]["manifestUnlistedAssets"], 0);
    for asset in envelope["summary"]["assets"].as_array().unwrap() {
        if asset["animated"] == true {
            assert_eq!(asset["loopCount"], 0);
            assert_eq!(asset["alpha"], true);
            assert!(
                asset["frames"].as_u64().is_some_and(|frames| frames > 1),
                "animated assets must have more than one frame"
            );
        }
    }
}

#[test]
fn repository_localization_audit_envelope_conforms_to_the_published_contract() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let envelope = run_cli(&root, &["localization", "audit"]);
    validate_operation(LOCALIZATION_AUDIT_URN, &envelope);
    assert_eq!(envelope["operation"], "localization.audit");
    assert_eq!(envelope["errors"], serde_json::json!([]));
    assert_eq!(envelope["summary"]["zhRawKeys"], 10_396);
    assert_eq!(envelope["summary"]["vi"]["usableKeys"], 10_237);
    assert_eq!(envelope["summary"]["vi"]["missingKeys"], 159);
    assert_eq!(envelope["summary"]["vi"]["translatedKeys"], 10_237);
    assert_eq!(envelope["summary"]["vi"]["crowdinUsableKeys"], 1_164);
    assert_eq!(envelope["summary"]["vi"]["sourceCounts"]["secondary"], 669);
    assert_eq!(
        envelope["summary"]["vi"]["sourceCounts"]["reuse-crowdin"],
        203
    );
    assert_eq!(
        envelope["summary"]["vi"]["sourceCounts"]["legacy-dist-v30"],
        8_201
    );
    assert_eq!(envelope["summary"]["enKeys"], 858);
    assert_eq!(envelope["summary"]["story"]["records"], 1_214);
    assert_eq!(
        envelope["summary"]["story"]["recordsWithoutVietnamese"],
        528
    );
    assert_eq!(envelope["summary"]["oracle"]["available"], true);
    assert_eq!(
        envelope["summary"]["oracle"]["mismatches"],
        serde_json::json!([])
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
    let source_validate_schema: Value = serde_json::from_str(SOURCE_VALIDATE_SCHEMA).unwrap();
    let normalize_tables_schema: Value = serde_json::from_str(NORMALIZE_TABLES_SCHEMA).unwrap();
    let version_diff_schema: Value = serde_json::from_str(VERSION_DIFF_SCHEMA).unwrap();
    let assets_inventory_schema: Value = serde_json::from_str(ASSETS_INVENTORY_SCHEMA).unwrap();
    let localization_audit_schema: Value = serde_json::from_str(LOCALIZATION_AUDIT_SCHEMA).unwrap();

    jsonschema::meta::validate(&envelope_schema).unwrap();
    jsonschema::meta::validate(&source_schema).unwrap();
    jsonschema::meta::validate(&inventory_schema).unwrap();
    jsonschema::meta::validate(&schema_detect_schema).unwrap();
    jsonschema::meta::validate(&source_validate_schema).unwrap();
    jsonschema::meta::validate(&normalize_tables_schema).unwrap();
    jsonschema::meta::validate(&version_diff_schema).unwrap();
    jsonschema::meta::validate(&assets_inventory_schema).unwrap();
    jsonschema::meta::validate(&localization_audit_schema).unwrap();

    let registry = Registry::new()
        .add(ENVELOPE_URN, envelope_schema)
        .unwrap()
        .add(SOURCE_VERIFY_URN, source_schema)
        .unwrap()
        .add(INVENTORY_URN, inventory_schema)
        .unwrap()
        .add(SCHEMA_DETECT_URN, schema_detect_schema)
        .unwrap()
        .add(SOURCE_VALIDATE_URN, source_validate_schema)
        .unwrap()
        .add(NORMALIZE_TABLES_URN, normalize_tables_schema)
        .unwrap()
        .add(VERSION_DIFF_URN, version_diff_schema)
        .unwrap()
        .add(ASSETS_INVENTORY_URN, assets_inventory_schema)
        .unwrap()
        .add(LOCALIZATION_AUDIT_URN, localization_audit_schema)
        .unwrap()
        .prepare()
        .unwrap();

    let schema = match schema_urn {
        SOURCE_VERIFY_URN => serde_json::from_str::<Value>(SOURCE_VERIFY_SCHEMA).unwrap(),
        INVENTORY_URN => serde_json::from_str::<Value>(INVENTORY_SCHEMA).unwrap(),
        SCHEMA_DETECT_URN => serde_json::from_str::<Value>(SCHEMA_DETECT_SCHEMA).unwrap(),
        SOURCE_VALIDATE_URN => serde_json::from_str::<Value>(SOURCE_VALIDATE_SCHEMA).unwrap(),
        NORMALIZE_TABLES_URN => serde_json::from_str::<Value>(NORMALIZE_TABLES_SCHEMA).unwrap(),
        VERSION_DIFF_URN => serde_json::from_str::<Value>(VERSION_DIFF_SCHEMA).unwrap(),
        ASSETS_INVENTORY_URN => serde_json::from_str::<Value>(ASSETS_INVENTORY_SCHEMA).unwrap(),
        LOCALIZATION_AUDIT_URN => serde_json::from_str::<Value>(LOCALIZATION_AUDIT_SCHEMA).unwrap(),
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
    let root = root.to_str().expect("fixture path must be UTF-8");
    let mut full_args = args.to_vec();
    full_args.push("--root");
    full_args.push(root);
    run_cli_raw(&full_args)
}

fn run_cli_raw(args: &[&str]) -> Value {
    let output = Command::new(env!("CARGO_BIN_EXE_zeroera"))
        .args(args)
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
