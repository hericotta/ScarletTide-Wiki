# Rust migration Phase 2 — contract validation, inventory, and parity

Status: complete and committed separately as `c477b38` (2026-12-07). Full
normalized producer parity is not claimed, and no data integration or
TypeScript cutover was performed.

## Scope completed

1. Added full JSON Schema validation for the published contracts.
   - Added the `jsonschema` crate as a test-only dependency.
   - The validator uses draft 2020-12, an offline registry, and the published
     `contracts/v1` schemas.
   - The test suite meta-validates every schema and validates actual CLI
     envelopes for `source.verify` and `inventory`, including a real repository
     inventory envelope.
   - Negative conformance tests prove the validator rejects missing required
     fields, the wrong operation, and incomplete operation-specific summaries.
2. Added `contracts/v1/inventory.schema.json` without changing the existing v1
   envelope or `source.verify` contract.
3. Added the read-only `zeroera inventory` operation.
   - Reads the 156 source tables and the existing 16 `data/normalized/*.json`
     artifacts.
   - Emits per-file SHA-256 values and byte sizes.
   - Re-emits the source table index with the same fields as the TypeScript
     `data/normalized/tables-index.json`.
   - Emits normalized-file root types and counts.
   - Has no report option and does not write to the repository.
4. Added a read-only Node parity harness at
   `scripts/check-rust-parity.mjs`.
5. Added `npm run rust:inventory` and `npm run rust:parity`.

## Evidence

Commands run from the repository root:

```sh
cargo fmt --manifest-path tools/zeroera/Cargo.toml -- --check
cargo clippy --manifest-path tools/zeroera/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path tools/zeroera/Cargo.toml --no-fail-fast
npm run rust:inventory
npm run rust:parity
npm run rust:source-verify
```

Results:

```text
cargo fmt --check
  passed

cargo clippy --all-targets -- -D warnings
  passed

cargo test
  12 unit tests passed
  6 contract-conformance tests passed
  (including rejection of missing, wrong-operation, and incomplete-summary envelopes)
  0 failed

rust inventory
  operation: inventory
  status: warning (5 known empty source tables)
  exitCode: 0
  source tables: 156
  source records: 14,286
  source bytes: 5,928,775
  empty tables: Activity, Blueprint, EquipLevelUP, SkinVoice, VoiceFestival
  duplicate-ID tables: 0
  normalized files: 16
  normalized bytes: 16,670,746
  errors: 0
  warnings: 5

rust/TypeScript parity
  source table index vs tables-index.json: exact deep equality
  source table count vs meta.json: 156
  source records vs meta.json: 14,286
  empty-table list vs meta.json: exact match
  normalized file count: 16
  normalized file SHA-256, byte size, root type, and count vs disk: exact match
  normalized entity counts vs meta.json: exact match
  empty-table warnings vs meta.json: exact match
  no repository files written

source verify
  8/8 listed files verified
  errors: 0
  warnings: 0
```

## Contract validation details

The validation suite is in
`tools/zeroera/tests/contract_conformance.rs`. It uses the published schemas as
the authority:

- `contracts/v1/operation-envelope.schema.json`
- `contracts/v1/source-verify.schema.json`
- `contracts/v1/inventory.schema.json`

The validator is constructed with an in-memory registry and `.offline()` so a
missing reference fails instead of being fetched. The tests validate successful,
failed, warning-only, fixture, and real-repository envelopes.

There is still no production runtime dependency on the Rust validator. It is a
test gate, not a new HTTP or TypeScript runtime path.

## Parity meaning and limits

Verified in Phase 2:

- Rust emits a source table index that is field-for-field equal to the
  TypeScript-generated `data/normalized/tables-index.json`, including records,
  field order, ID field, empty flags, duplicate ID counts, SHA-256, and bytes.
- Rust reads the existing TypeScript normalized artifacts and reproduces their
  SHA-256 values, byte sizes, root types, and top-level counts.
- Rust counts and the TypeScript `meta.json` entity counts agree for every
  normalized file that has a corresponding count in `meta.json`.
- Known empty source tables are reported as warnings rather than hidden.

Not verified in Phase 2:

- Rust does not generate `characters.json`, `skills.json`, `story.json`,
  `search-index.json`, or the other normalized entity files.
- Therefore full producer parity between a future Rust normalization pipeline
  and `scripts/build-data.mjs` remains unproven.
- The TypeScript pipeline remains the only producer of normalized data and
  remains authoritative.

No data integration was considered or performed. The producer-parity gap is a
hard gate before any TypeScript consumption of Rust output or data cutover.

## Read-only verification

The inventory operation and parity harness only read source and normalized
files. The inventory command has no report flag. The parity harness writes no
files and prints discrepancy details instead of normalizing differences away.

Source manifests, source tables, normalized JSON, static assets, and the
TypeScript pipeline were not modified by Phase 2.

## Safety boundaries

- No existing TypeScript pipeline file was modified.
- No production data was migrated or overwritten.
- No database operation was performed.
- No asset or UI implementation was started.
- Phase 2 was committed separately as `c477b38`; no deployment or production
  verification was performed.
- The Rust CLI remains outside the SvelteKit, Netlify, and runtime paths.
- No Rust HTTP service, WASM module, FFI bridge, native Node addon, or SQLite
  store was added.

## Next gate

Before any data integration:

1. Implement a separate Rust normalization dry-run for the TypeScript outputs,
   or an equivalent producer-parity design.
2. Prove semantic equivalence for every normalized entity file, including
   localization layering, item identity, story records, and the search index.
3. Keep the TypeScript output authoritative until the parity result is reviewed
   and explicitly approved.

Phase 3 added the read-only importer/schema detector in
`docs/RUST_PHASE_3.md`; it does not change this gate.
