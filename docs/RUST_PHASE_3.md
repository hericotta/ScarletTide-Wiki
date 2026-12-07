# Rust migration Phase 3 — source importer and schema detection

Status: complete and read-only (2026-12-07). The TypeScript pipeline remains the
only producer of normalized domain entities. No data integration or production
cutover was performed.

## Scope completed

1. Added the read-only `zeroera schema detect` operation.
   - Reads every extracted JSON table in
     `data/source/game-tables/ScarletTide-ZeroEra-GameTables`.
   - Emits per-table record counts, object/non-object row counts, field presence,
     null counts, missing counts, JSON type counts, array item types, object
     keys, nesting depth, exact ID-field selection, duplicate ID count, and ID
     uniqueness.
   - Uses exact identifier names only (`ID`, `id`, `Key`, `key`) and never
     guesses a primary key from a field name or value.
   - Treats integers and non-integral numbers as one numeric family for
     mixed-type detection.
   - Has no report option and writes nothing to the repository.
2. Added `contracts/v1/schema-detect.schema.json`.
   - The v1 operation envelope and the existing `source.verify` and `inventory`
     contracts were not changed.
3. Added full contract-conformance coverage for the new operation, including a
   real-repository envelope and a fixture with nested arrays, nested objects,
   nulls, duplicate IDs, non-object rows, and an empty table.
4. Extended the read-only parity harness with schema-level checks against the
   TypeScript-generated `tables-index.json`.
5. Added `npm run rust:schema-detect`.

## Evidence

Commands run from the repository root:

```sh
cargo fmt --manifest-path tools/zeroera/Cargo.toml -- --check
cargo clippy --manifest-path tools/zeroera/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path tools/zeroera/Cargo.toml --no-fail-fast
npm run rust:parity
```

Results:

```text
cargo fmt --check                  passed
cargo clippy --all-targets -D warnings
                                   passed
cargo test                         15 unit + 8 contract tests passed, 0 failed
```

Real repository schema detection:

```text
operation: schema.detect
status: warning
exitCode: 0
tables: 156
records: 14,286
object records: 14,286
non-object records: 0
field entries: 1,413
unique field names: 664
empty tables: Activity, Blueprint, EquipLevelUP, SkinVoice, VoiceFestival
tables without an exact ID field: 0
tables with duplicate IDs: 0
mixed-type fields: 0
source bytes: 5,928,775
errors: 0
warnings: 5
```

The five warnings are the five known empty source tables. The operation exits
`0` when only warnings are present and `1` when source files are missing,
unreadable, malformed, or have a non-array root.

Parity additions:

```text
schema.detect operation, contract version, errors, exit code: exact
table names and count vs tables-index.json: exact
source record count vs tables-index.json: exact
source byte count vs tables-index.json: exact
empty tables vs tables-index.json: exact
duplicate-ID table count vs tables-index.json: exact
field entries and unique field names vs tables-index.json: exact
per-table records, field names, ID field, empty flag, duplicate IDs: exact
```

The parity harness remains read-only and reports discrepancies instead of
normalizing them away.

## What was not done

- No normalized domain entity files were produced by Rust.
- No localization layering, item identity, story projection, search index, or
  domain normalization logic was ported.
- No ZIP/archive import inspection was added; the existing TypeScript admin
  dry-run remains authoritative for uploaded archives.
- No TypeScript code consumes Rust output.
- No table-specific JSON Schemas were added for the 156 raw tables.
- No source, normalized, static, or TypeScript application files were modified
  by the new operation.

The producer-parity gate from Phase 2 remains in force: Rust must generate every
normalized entity artifact semantically identically to the TypeScript pipeline,
and the result must be reviewed, before any data integration.

## Next gate

1. Add read-only source validation and a normalization dry-run/staging design.
2. Keep unknown fields, source record order, and all source identity constraints
   intact.
3. Compare Rust normalization output with the TypeScript outputs before any
   consumption or cutover.
