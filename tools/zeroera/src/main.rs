#![forbid(unsafe_code)]

mod assets;
mod contract;
mod hashing;
mod inventory;
mod js;
mod localization;
mod normalize;
mod schema_detect;
mod source_tables;
mod source_verify;
mod sums;
mod time;
mod validate;
mod version_diff;

use contract::{ArtifactRecord, Envelope, Issue};
use std::env;
use std::ffi::OsString;
use std::path::PathBuf;
use std::process::ExitCode;

const HELP: &str = "\
zeroera - local-first read-only operations for the Scarlet Tide wiki

Usage:
  zeroera source verify [--root PATH] [--report PATH]
  zeroera source validate [--root PATH]
  zeroera inventory [--root PATH]
  zeroera schema detect [--root PATH]
  zeroera normalize tables [--root PATH] [--out PATH]
  zeroera version diff --base PATH --target PATH [--base-complete] [--target-complete]
  zeroera assets inventory [--root PATH] [--manifest PATH] [--source PATH]
  zeroera localization audit [--root PATH]
  zeroera --help
  zeroera --version

Commands:
  source verify   Verify data/source/SHA256SUMS and
                  data/secondary/SHA256SUMS without modifying data.
  source validate Run structural and explicit referential checks over the
                  source tables without modifying data.
  inventory       Fingerprint source tables and existing normalized artifacts
                  without modifying data.
  schema detect   Infer source-table fields, types, ID candidates, and nested
                  shapes without modifying data.
  normalize tables
                  Plan a lossless canonical copy of every source table; with
                  --out, write it to a new staging directory. Never targets
                  data/source, data/normalized, .git, or the repository root.
  version diff    Compare two source snapshots without treating missing
                  records or tables as deletions unless the target snapshot is
                  explicitly declared complete.
  assets inventory
                  Inventory static assets, inspect PNG/WebP/SVG metadata, and
                  validate an optional asset manifest without writing files.
  localization audit
                  Recompute the VI/EN source layers and report gaps without
                  inventing translations or writing files.

Options:
  --root PATH     Repository root. Defaults to the current directory.
  --out PATH      New output directory for `normalize tables`; omit for a
                  read-only dry-run.
  --report PATH   Also write the versioned JSON operation envelope to PATH
                  (source verify only).

Every operation result is emitted as JSON on stdout using the contracts/v1
operation envelope. A failed operation exits with code 1; usage errors exit
with code 2. --help and --version are local CLI output and do not emit an
operation envelope.
";

const SOURCE_VERIFY_HELP: &str = "\
Usage: zeroera source verify [--root PATH] [--report PATH]

Reads both source manifests, computes SHA-256 for every listed file, and
emits a versioned JSON operation envelope. No project data is modified.
";

const SOURCE_VALIDATE_HELP: &str = "\
Usage: zeroera source validate [--root PATH]

Runs structural checks and explicit source-table referential checks, then
emits a versioned JSON operation envelope. Unresolved references are warnings;
malformed source files are errors. No project data is modified.
";

const INVENTORY_HELP: &str = "\
Usage: zeroera inventory [--root PATH]

Reads the source tables and existing data/normalized artifacts, computes
SHA-256 fingerprints, and emits a versioned JSON operation envelope. The
command does not write to the repository.
";

const SCHEMA_DETECT_HELP: &str = "\
Usage: zeroera schema detect [--root PATH]

Reads every extracted source table, infers field presence, nullability, JSON
types, array item types, object keys, nesting depth, and exact ID fields, and
emits a versioned JSON operation envelope. The command does not write to the
repository.
";

const NORMALIZE_TABLES_HELP: &str = "\
Usage: zeroera normalize tables [--root PATH] [--out PATH]

Plans a lossless canonical copy of every extracted source table. With --out,
writes to a new staging directory and a normalization manifest. The output path
must not already exist and must not be inside data/source, data/normalized,
.git, or the repository root. Without --out, the operation is a read-only
dry-run.
";

const VERSION_DIFF_HELP: &str = "\
Usage: zeroera version diff --base PATH --target PATH [--base-complete] [--target-complete]

Compares two source snapshots. Each PATH may be a repository root or a direct
directory of JSON tables. Missing records and tables are classified as
missing/incomplete by default; pass --base-complete or --target-complete only
when that snapshot is known to be complete. The command is read-only.
";

const ASSETS_INVENTORY_HELP: &str = "\
Usage: zeroera assets inventory [--root PATH] [--manifest PATH] [--source PATH]

Inventories static assets, inspects PNG/WebP/SVG container metadata, and
validates an optional asset manifest. --source additionally checks the
manifest's original asset hashes and requires --manifest. The command is
read-only and never modifies assets.
";

const LOCALIZATION_AUDIT_HELP: &str = "\
Usage: zeroera localization audit [--root PATH]

Recomputes the Vietnamese and English localization layers from the supplied
sources using the documented precedence, reports missing coverage, and compares
the counts with data/normalized/localization.json when it exists. No text is
machine-translated and no file is written.
";

fn main() -> ExitCode {
    let started_at = time::now_rfc3339();
    let operation_id = contract::new_operation_id();
    let args: Vec<OsString> = env::args_os().skip(1).collect();
    let exit_code = run(&args, &operation_id, &started_at);
    ExitCode::from(exit_code as u8)
}

fn run(args: &[OsString], operation_id: &str, started_at: &str) -> i32 {
    if args.is_empty() {
        print!("{HELP}");
        return 2;
    }

    let command = args[0].to_string_lossy();
    match command.as_ref() {
        "-h" | "--help" | "help" => {
            print!("{HELP}");
            0
        }
        "-V" | "--version" => {
            println!("zeroera {}", env!("CARGO_PKG_VERSION"));
            0
        }
        "source" => {
            if args.len() < 2 {
                return emit_usage_error(
                    "source",
                    operation_id,
                    started_at,
                    "The source command requires a subcommand. Use `zeroera source verify` or `zeroera source validate`.",
                );
            }

            let subcommand = args[1].to_string_lossy();
            match subcommand.as_ref() {
                "verify" => {
                    if args[2..]
                        .iter()
                        .any(|argument| matches!(argument.to_str(), Some("-h" | "--help")))
                    {
                        print!("{SOURCE_VERIFY_HELP}");
                        return 0;
                    }

                    let options = match parse_verify_options(&args[2..]) {
                        Ok(options) => options,
                        Err(message) => {
                            return emit_usage_error(
                                "source.verify",
                                operation_id,
                                started_at,
                                &message,
                            );
                        }
                    };

                    run_verify(options, operation_id, started_at)
                }
                "validate" => {
                    if args[2..]
                        .iter()
                        .any(|argument| matches!(argument.to_str(), Some("-h" | "--help")))
                    {
                        print!("{SOURCE_VALIDATE_HELP}");
                        return 0;
                    }

                    let options = match parse_source_validate_options(&args[2..]) {
                        Ok(options) => options,
                        Err(message) => {
                            return emit_usage_error(
                                "source.validate",
                                operation_id,
                                started_at,
                                &message,
                            );
                        }
                    };

                    run_source_validate(options, operation_id, started_at)
                }
                _ => emit_usage_error(
                    "source",
                    operation_id,
                    started_at,
                    &format!(
                        "Unknown source subcommand `{subcommand}`. Use `zeroera source verify` or `zeroera source validate`."
                    ),
                ),
            }
        }
        "inventory" => {
            if args[1..]
                .iter()
                .any(|argument| matches!(argument.to_str(), Some("-h" | "--help")))
            {
                print!("{INVENTORY_HELP}");
                return 0;
            }

            let options = match parse_inventory_options(&args[1..]) {
                Ok(options) => options,
                Err(message) => {
                    return emit_usage_error("inventory", operation_id, started_at, &message);
                }
            };

            run_inventory(options, operation_id, started_at)
        }
        "schema" => {
            if args.len() < 2 {
                return emit_usage_error(
                    "schema",
                    operation_id,
                    started_at,
                    "The schema command requires a subcommand. Use `zeroera schema detect`.",
                );
            }

            let subcommand = args[1].to_string_lossy();
            if subcommand != "detect" {
                return emit_usage_error(
                    "schema",
                    operation_id,
                    started_at,
                    &format!(
                        "Unknown schema subcommand `{subcommand}`. Use `zeroera schema detect`."
                    ),
                );
            }

            if args[2..]
                .iter()
                .any(|argument| matches!(argument.to_str(), Some("-h" | "--help")))
            {
                print!("{SCHEMA_DETECT_HELP}");
                return 0;
            }

            let options = match parse_schema_detect_options(&args[2..]) {
                Ok(options) => options,
                Err(message) => {
                    return emit_usage_error("schema.detect", operation_id, started_at, &message);
                }
            };

            run_schema_detect(options, operation_id, started_at)
        }
        "normalize" => {
            if args.len() < 2 {
                return emit_usage_error(
                    "normalize",
                    operation_id,
                    started_at,
                    "The normalize command requires a subcommand. Use `zeroera normalize tables`.",
                );
            }

            let subcommand = args[1].to_string_lossy();
            if subcommand != "tables" {
                return emit_usage_error(
                    "normalize",
                    operation_id,
                    started_at,
                    &format!(
                        "Unknown normalize subcommand `{subcommand}`. Use `zeroera normalize tables`."
                    ),
                );
            }

            if args[2..]
                .iter()
                .any(|argument| matches!(argument.to_str(), Some("-h" | "--help")))
            {
                print!("{NORMALIZE_TABLES_HELP}");
                return 0;
            }

            let options = match parse_normalize_tables_options(&args[2..]) {
                Ok(options) => options,
                Err(message) => {
                    return emit_usage_error(
                        "normalize.tables",
                        operation_id,
                        started_at,
                        &message,
                    );
                }
            };

            run_normalize_tables(options, operation_id, started_at)
        }
        "version" => {
            if args.len() < 2 {
                println!("zeroera {}", env!("CARGO_PKG_VERSION"));
                return 0;
            }

            let subcommand = args[1].to_string_lossy();
            if subcommand != "diff" {
                return emit_usage_error(
                    "version",
                    operation_id,
                    started_at,
                    &format!(
                        "Unknown version subcommand `{subcommand}`. Use `zeroera version diff`."
                    ),
                );
            }

            if args[2..]
                .iter()
                .any(|argument| matches!(argument.to_str(), Some("-h" | "--help")))
            {
                print!("{VERSION_DIFF_HELP}");
                return 0;
            }

            let options = match parse_version_diff_options(&args[2..]) {
                Ok(options) => options,
                Err(message) => {
                    return emit_usage_error("version.diff", operation_id, started_at, &message);
                }
            };

            run_version_diff(options, operation_id, started_at)
        }
        "assets" => {
            if args.len() < 2 {
                return emit_usage_error(
                    "assets",
                    operation_id,
                    started_at,
                    "The assets command requires a subcommand. Use `zeroera assets inventory`.",
                );
            }

            let subcommand = args[1].to_string_lossy();
            if subcommand != "inventory" {
                return emit_usage_error(
                    "assets",
                    operation_id,
                    started_at,
                    &format!(
                        "Unknown assets subcommand `{subcommand}`. Use `zeroera assets inventory`."
                    ),
                );
            }

            if args[2..]
                .iter()
                .any(|argument| matches!(argument.to_str(), Some("-h" | "--help")))
            {
                print!("{ASSETS_INVENTORY_HELP}");
                return 0;
            }

            let options = match parse_assets_inventory_options(&args[2..]) {
                Ok(options) => options,
                Err(message) => {
                    return emit_usage_error(
                        "assets.inventory",
                        operation_id,
                        started_at,
                        &message,
                    );
                }
            };

            run_assets_inventory(options, operation_id, started_at)
        }
        "localization" => {
            if args.len() < 2 {
                return emit_usage_error(
                    "localization",
                    operation_id,
                    started_at,
                    "The localization command requires a subcommand. Use `zeroera localization audit`.",
                );
            }

            let subcommand = args[1].to_string_lossy();
            if subcommand != "audit" {
                return emit_usage_error(
                    "localization",
                    operation_id,
                    started_at,
                    &format!(
                        "Unknown localization subcommand `{subcommand}`. Use `zeroera localization audit`."
                    ),
                );
            }

            if args[2..]
                .iter()
                .any(|argument| matches!(argument.to_str(), Some("-h" | "--help")))
            {
                print!("{LOCALIZATION_AUDIT_HELP}");
                return 0;
            }

            let options = match parse_localization_audit_options(&args[2..]) {
                Ok(options) => options,
                Err(message) => {
                    return emit_usage_error(
                        "localization.audit",
                        operation_id,
                        started_at,
                        &message,
                    );
                }
            };

            run_localization_audit(options, operation_id, started_at)
        }
        _ => emit_usage_error(
            "cli",
            operation_id,
            started_at,
            &format!("Unknown command `{command}`. Use `zeroera --help`."),
        ),
    }
}

struct VerifyOptions {
    root: PathBuf,
    report: Option<PathBuf>,
}

fn parse_verify_options(args: &[OsString]) -> Result<VerifyOptions, String> {
    let mut root = None;
    let mut report = None;
    let mut index = 0usize;

    while index < args.len() {
        let argument = args[index]
            .to_str()
            .ok_or_else(|| "Options must be valid UTF-8.".to_string())?;

        match argument {
            "--root" => {
                index += 1;
                let value = args
                    .get(index)
                    .ok_or_else(|| "--root requires a directory path.".to_string())?;
                root = Some(PathBuf::from(value));
            }
            "--report" => {
                index += 1;
                let value = args
                    .get(index)
                    .ok_or_else(|| "--report requires a file path.".to_string())?;
                report = Some(PathBuf::from(value));
            }
            _ => return Err(format!("Unknown option `{argument}`.")),
        }

        index += 1;
    }

    let root = match root {
        Some(root) => root,
        None => env::current_dir()
            .map_err(|error| format!("Could not determine the current directory: {error}"))?,
    };

    Ok(VerifyOptions { root, report })
}

fn run_verify(options: VerifyOptions, operation_id: &str, started_at: &str) -> i32 {
    let outcome = source_verify::verify(&options.root);
    let mut envelope = Envelope::new("source.verify", operation_id, started_at);
    envelope.inputs = outcome.inputs;
    envelope.outputs = outcome.outputs;
    envelope.summary = outcome.summary;
    envelope.errors = outcome.errors;
    envelope.warnings = outcome.warnings;

    if let Some(report_path) = &options.report {
        envelope.reports.push(ArtifactRecord::new(
            "operation-envelope",
            report_path.display().to_string(),
        ));
    }

    let mut envelope = envelope.finalize();

    if let Some(report_path) = &options.report {
        match envelope.to_json_pretty() {
            Ok(json) => {
                if let Err(error) = contract::write_report(report_path, &json) {
                    envelope.errors.push(
                        Issue::error(
                            "REPORT_WRITE_FAILED",
                            format!(
                                "Could not write the operation report to {}: {error}",
                                report_path.display()
                            ),
                        )
                        .with_path(report_path.display().to_string()),
                    );
                    envelope = envelope.finalize();
                }
            }
            Err(error) => {
                envelope.errors.push(Issue::error(
                    "REPORT_SERIALIZE_FAILED",
                    format!("Could not serialize the operation report: {error}"),
                ));
                envelope = envelope.finalize();
            }
        }
    }

    print_envelope(&envelope)
}

fn emit_usage_error(operation: &str, operation_id: &str, started_at: &str, message: &str) -> i32 {
    let mut envelope = Envelope::new(operation, operation_id, started_at);
    envelope
        .errors
        .push(Issue::error("CLI_USAGE", message.to_string()));
    print_envelope(&envelope.finalize())
}

fn print_envelope(envelope: &Envelope) -> i32 {
    match envelope.to_json_pretty() {
        Ok(json) => {
            println!("{json}");
            envelope.exit_code
        }
        Err(error) => {
            eprintln!("zeroera: could not serialize operation envelope: {error}");
            1
        }
    }
}

struct InventoryOptions {
    root: PathBuf,
}

fn parse_inventory_options(args: &[OsString]) -> Result<InventoryOptions, String> {
    let mut root = None;
    let mut index = 0usize;

    while index < args.len() {
        let argument = args[index]
            .to_str()
            .ok_or_else(|| "Options must be valid UTF-8.".to_string())?;

        match argument {
            "--root" => {
                index += 1;
                let value = args
                    .get(index)
                    .ok_or_else(|| "--root requires a directory path.".to_string())?;
                root = Some(PathBuf::from(value));
            }
            _ => return Err(format!("Unknown option `{argument}`.")),
        }

        index += 1;
    }

    let root = match root {
        Some(root) => root,
        None => env::current_dir()
            .map_err(|error| format!("Could not determine the current directory: {error}"))?,
    };

    Ok(InventoryOptions { root })
}

fn run_inventory(options: InventoryOptions, operation_id: &str, started_at: &str) -> i32 {
    let outcome = inventory::inventory(&options.root);
    let mut envelope = Envelope::new("inventory", operation_id, started_at);
    envelope.inputs = outcome.inputs;
    envelope.outputs = outcome.outputs;
    envelope.summary = outcome.summary;
    envelope.errors = outcome.errors;
    envelope.warnings = outcome.warnings;

    print_envelope(&envelope.finalize())
}

struct SchemaDetectOptions {
    root: PathBuf,
}

fn parse_schema_detect_options(args: &[OsString]) -> Result<SchemaDetectOptions, String> {
    let mut root = None;
    let mut index = 0usize;

    while index < args.len() {
        let argument = args[index]
            .to_str()
            .ok_or_else(|| "Options must be valid UTF-8.".to_string())?;

        match argument {
            "--root" => {
                index += 1;
                let value = args
                    .get(index)
                    .ok_or_else(|| "--root requires a directory path.".to_string())?;
                root = Some(PathBuf::from(value));
            }
            _ => return Err(format!("Unknown option `{argument}`.")),
        }

        index += 1;
    }

    let root = match root {
        Some(root) => root,
        None => env::current_dir()
            .map_err(|error| format!("Could not determine the current directory: {error}"))?,
    };

    Ok(SchemaDetectOptions { root })
}

fn run_schema_detect(options: SchemaDetectOptions, operation_id: &str, started_at: &str) -> i32 {
    let outcome = schema_detect::detect(&options.root);
    let mut envelope = Envelope::new("schema.detect", operation_id, started_at);
    envelope.inputs = outcome.inputs;
    envelope.outputs = outcome.outputs;
    envelope.summary = outcome.summary;
    envelope.errors = outcome.errors;
    envelope.warnings = outcome.warnings;

    print_envelope(&envelope.finalize())
}

struct SourceValidateOptions {
    root: PathBuf,
}

fn parse_source_validate_options(args: &[OsString]) -> Result<SourceValidateOptions, String> {
    let mut root = None;
    let mut index = 0usize;

    while index < args.len() {
        let argument = args[index]
            .to_str()
            .ok_or_else(|| "Options must be valid UTF-8.".to_string())?;

        match argument {
            "--root" => {
                index += 1;
                let value = args
                    .get(index)
                    .ok_or_else(|| "--root requires a directory path.".to_string())?;
                root = Some(PathBuf::from(value));
            }
            _ => return Err(format!("Unknown option `{argument}`.")),
        }

        index += 1;
    }

    let root = match root {
        Some(root) => root,
        None => env::current_dir()
            .map_err(|error| format!("Could not determine the current directory: {error}"))?,
    };

    Ok(SourceValidateOptions { root })
}

fn run_source_validate(
    options: SourceValidateOptions,
    operation_id: &str,
    started_at: &str,
) -> i32 {
    let outcome = validate::validate(&options.root);
    let mut envelope = Envelope::new("source.validate", operation_id, started_at);
    envelope.inputs = outcome.inputs;
    envelope.outputs = outcome.outputs;
    envelope.summary = outcome.summary;
    envelope.errors = outcome.errors;
    envelope.warnings = outcome.warnings;

    print_envelope(&envelope.finalize())
}

struct NormalizeTablesOptions {
    root: PathBuf,
    out: Option<PathBuf>,
}

fn parse_normalize_tables_options(args: &[OsString]) -> Result<NormalizeTablesOptions, String> {
    let mut root = None;
    let mut out = None;
    let mut index = 0usize;

    while index < args.len() {
        let argument = args[index]
            .to_str()
            .ok_or_else(|| "Options must be valid UTF-8.".to_string())?;

        match argument {
            "--root" => {
                index += 1;
                let value = args
                    .get(index)
                    .ok_or_else(|| "--root requires a directory path.".to_string())?;
                root = Some(PathBuf::from(value));
            }
            "--out" => {
                index += 1;
                let value = args
                    .get(index)
                    .ok_or_else(|| "--out requires a directory path.".to_string())?;
                out = Some(PathBuf::from(value));
            }
            _ => return Err(format!("Unknown option `{argument}`.")),
        }

        index += 1;
    }

    let root = match root {
        Some(root) => root,
        None => env::current_dir()
            .map_err(|error| format!("Could not determine the current directory: {error}"))?,
    };

    Ok(NormalizeTablesOptions { root, out })
}

fn run_normalize_tables(
    options: NormalizeTablesOptions,
    operation_id: &str,
    started_at: &str,
) -> i32 {
    let outcome = normalize::normalize_tables(&options.root, options.out.as_deref());
    let mut envelope = Envelope::new("normalize.tables", operation_id, started_at);
    envelope.inputs = outcome.inputs;
    envelope.outputs = outcome.outputs;
    envelope.summary = outcome.summary;
    envelope.errors = outcome.errors;
    envelope.warnings = outcome.warnings;

    print_envelope(&envelope.finalize())
}

struct VersionDiffOptions {
    base: PathBuf,
    target: PathBuf,
    base_complete: bool,
    target_complete: bool,
}

fn parse_version_diff_options(args: &[OsString]) -> Result<VersionDiffOptions, String> {
    let mut base = None;
    let mut target = None;
    let mut base_complete = false;
    let mut target_complete = false;
    let mut index = 0usize;

    while index < args.len() {
        let argument = args[index]
            .to_str()
            .ok_or_else(|| "Options must be valid UTF-8.".to_string())?;

        match argument {
            "--base" => {
                index += 1;
                let value = args
                    .get(index)
                    .ok_or_else(|| "--base requires a directory path.".to_string())?;
                base = Some(PathBuf::from(value));
            }
            "--target" => {
                index += 1;
                let value = args
                    .get(index)
                    .ok_or_else(|| "--target requires a directory path.".to_string())?;
                target = Some(PathBuf::from(value));
            }
            "--base-complete" => base_complete = true,
            "--target-complete" => target_complete = true,
            _ => return Err(format!("Unknown option `{argument}`.")),
        }

        index += 1;
    }

    Ok(VersionDiffOptions {
        base: base.ok_or_else(|| "--base is required.".to_string())?,
        target: target.ok_or_else(|| "--target is required.".to_string())?,
        base_complete,
        target_complete,
    })
}

fn run_version_diff(options: VersionDiffOptions, operation_id: &str, started_at: &str) -> i32 {
    let outcome = version_diff::diff(
        &options.base,
        &options.target,
        options.base_complete,
        options.target_complete,
    );
    let mut envelope = Envelope::new("version.diff", operation_id, started_at);
    envelope.inputs = outcome.inputs;
    envelope.outputs = outcome.outputs;
    envelope.summary = outcome.summary;
    envelope.errors = outcome.errors;
    envelope.warnings = outcome.warnings;

    print_envelope(&envelope.finalize())
}

struct AssetsInventoryOptions {
    root: PathBuf,
    source: Option<PathBuf>,
    manifest: Option<PathBuf>,
}

fn parse_assets_inventory_options(args: &[OsString]) -> Result<AssetsInventoryOptions, String> {
    let mut root = None;
    let mut source = None;
    let mut manifest = None;
    let mut index = 0usize;

    while index < args.len() {
        let argument = args[index]
            .to_str()
            .ok_or_else(|| "Options must be valid UTF-8.".to_string())?;

        match argument {
            "--root" => {
                index += 1;
                let value = args
                    .get(index)
                    .ok_or_else(|| "--root requires a directory path.".to_string())?;
                root = Some(PathBuf::from(value));
            }
            "--source" => {
                index += 1;
                let value = args
                    .get(index)
                    .ok_or_else(|| "--source requires a directory path.".to_string())?;
                source = Some(PathBuf::from(value));
            }
            "--manifest" => {
                index += 1;
                let value = args
                    .get(index)
                    .ok_or_else(|| "--manifest requires a file path.".to_string())?;
                manifest = Some(PathBuf::from(value));
            }
            _ => return Err(format!("Unknown option `{argument}`.")),
        }

        index += 1;
    }

    if source.is_some() && manifest.is_none() {
        return Err("--source requires --manifest.".to_string());
    }

    let root = match root {
        Some(root) => root,
        None => env::current_dir()
            .map_err(|error| format!("Could not determine the current directory: {error}"))?,
    };

    Ok(AssetsInventoryOptions {
        root,
        source,
        manifest,
    })
}

fn run_assets_inventory(
    options: AssetsInventoryOptions,
    operation_id: &str,
    started_at: &str,
) -> i32 {
    let outcome = assets::inventory(
        &options.root,
        options.source.as_deref(),
        options.manifest.as_deref(),
    );
    let mut envelope = Envelope::new("assets.inventory", operation_id, started_at);
    envelope.inputs = outcome.inputs;
    envelope.outputs = outcome.outputs;
    envelope.summary = outcome.summary;
    envelope.errors = outcome.errors;
    envelope.warnings = outcome.warnings;

    print_envelope(&envelope.finalize())
}

struct LocalizationAuditOptions {
    root: PathBuf,
}

fn parse_localization_audit_options(args: &[OsString]) -> Result<LocalizationAuditOptions, String> {
    let mut root = None;
    let mut index = 0usize;

    while index < args.len() {
        let argument = args[index]
            .to_str()
            .ok_or_else(|| "Options must be valid UTF-8.".to_string())?;

        match argument {
            "--root" => {
                index += 1;
                let value = args
                    .get(index)
                    .ok_or_else(|| "--root requires a directory path.".to_string())?;
                root = Some(PathBuf::from(value));
            }
            _ => return Err(format!("Unknown option `{argument}`.")),
        }

        index += 1;
    }

    let root = match root {
        Some(root) => root,
        None => env::current_dir()
            .map_err(|error| format!("Could not determine the current directory: {error}"))?,
    };

    Ok(LocalizationAuditOptions { root })
}

fn run_localization_audit(
    options: LocalizationAuditOptions,
    operation_id: &str,
    started_at: &str,
) -> i32 {
    let outcome = localization::audit(&options.root);
    let mut envelope = Envelope::new("localization.audit", operation_id, started_at);
    envelope.inputs = outcome.inputs;
    envelope.outputs = outcome.outputs;
    envelope.summary = outcome.summary;
    envelope.errors = outcome.errors;
    envelope.warnings = outcome.warnings;

    print_envelope(&envelope.finalize())
}
