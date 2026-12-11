# Rust/TypeScript operation contracts

These schemas define the JSON boundary between local Rust operations and the
existing SvelteKit/TypeScript application.

## Versioning

- `v1` is the initial contract family.
- `contractVersion` is currently `1.0.0`.
- A schema change that removes or redefines a field requires a new contract
  version. Additive fields must be introduced through a new schema version
  before TypeScript begins depending on them.
- Operation IDs are generated per invocation by the Rust CLI. They are not
  deterministic content identifiers.
- Source files are referenced by repository-relative paths. Absolute paths
  are not part of the v1 contract.

## Files

| File | Purpose |
| --- | --- |
| `v1/operation-envelope.schema.json` | Common envelope for every cross-language operation. |
| `v1/source-verify.schema.json` | Additional result constraints for `source.verify`. |
| `v1/inventory.schema.json` | Additional result constraints for the read-only `inventory` operation. |
| `v1/schema-detect.schema.json` | Additional result constraints for the read-only `schema.detect` operation. |
| `v1/source-validate.schema.json` | Additional result constraints for the read-only `source.validate` operation. |
| `v1/normalize-tables.schema.json` | Additional result constraints for the `normalize.tables` dry-run or explicitly staged write. |
| `v1/version-diff.schema.json` | Additional result constraints for the read-only `version.diff` operation. |
| `v1/assets-inventory.schema.json` | Additional result constraints for the read-only `assets.inventory` operation. |
| `v1/localization-audit.schema.json` | Additional result constraints for the read-only `localization.audit` operation. |

## Envelope rules

Every operation returns:

- `contractVersion`, `operation`, and a unique `operationId`.
- `status` and an `exitCode` that agree with the generated issues.
- UTC `startedAt` and `finishedAt` timestamps.
- `inputs`, `outputs`, and `reports` with relative paths and optional hashes.
- A machine-readable `summary`.
- Structured `errors` and `warnings` with stable uppercase codes.

The operation must not silently drop unknown source fields. Unknown fields are
outside this envelope contract and remain the responsibility of the operation's
own versioned input/output schema.

## Local commands

From the repository root:

```sh
cargo run --manifest-path tools/zeroera/Cargo.toml -- source verify
cargo run --manifest-path tools/zeroera/Cargo.toml -- source verify --root . --report /data/data/com.termux/files/usr/tmp/opencode/source-verify.json
cargo run --manifest-path tools/zeroera/Cargo.toml -- inventory --root .
cargo run --manifest-path tools/zeroera/Cargo.toml -- schema detect --root .
cargo run --manifest-path tools/zeroera/Cargo.toml -- source validate --root .
cargo run --manifest-path tools/zeroera/Cargo.toml -- normalize tables --root .
cargo run --manifest-path tools/zeroera/Cargo.toml -- normalize tables --root . --out /data/data/com.termux/files/usr/tmp/opencode/zeroera-normalized
cargo run --manifest-path tools/zeroera/Cargo.toml -- version diff --base . --target .
cargo run --manifest-path tools/zeroera/Cargo.toml -- assets inventory --manifest static/data/assets/asset-manifest.json
cargo run --manifest-path tools/zeroera/Cargo.toml -- localization audit
```

The verifier reads `data/source/SHA256SUMS` and
`data/secondary/SHA256SUMS`. It does not modify either manifest or any source
data file. A report is written only when `--report` is supplied.

The inventory command reads the 156 source tables and the existing
`data/normalized/*.json` artifacts. It emits SHA-256 fingerprints, source table
metadata, and normalized-file counts without writing a report or modifying
project data. See `docs/RUST_PHASE_2.md`.

The schema detection command reads every extracted source table and emits
field presence, nullability, JSON type counts, array item types, object keys,
nesting depth, exact ID-field selection, duplicate-ID counts, and ID
uniqueness. It is read-only and has no report option. See
`docs/RUST_PHASE_3.md`.

The source validation command adds explicit referential checks to the
structural schema checks. Unresolved references are warnings, not silently
corrected data. It is read-only. See `docs/RUST_PHASE_4.md`.

The table normalization command is a dry-run unless `--out PATH` is supplied.
It preserves complete row objects, row order, and unknown fields while
canonicalizing JSON formatting. A write requires a new output directory and
refuses the repository root, `data/source`, `data/normalized`, and `.git`. It
does not produce the TypeScript domain entity files. See
`docs/RUST_PHASE_4.md`.

The version diff command compares two source snapshots without modifying
either. Each snapshot path may be a repository root or a direct JSON table
directory. Records or tables present only in the base are classified as
missing/incomplete unless `--target-complete` is explicitly supplied; records
or tables present only in the target are unverified additions unless
`--base-complete` is supplied. See `docs/RUST_PHASE_5.md`.

The asset inventory command reads `static` assets, inspects PNG/WebP/SVG
container metadata, and validates an optional asset manifest. `--manifest` and
`--source` are resolved relative to `--root` unless absolute. It never writes
or modifies assets. See `docs/RUST_PHASE_6.md`.

The localization audit recomputes the VI/EN source layers with the documented
precedence, reports coverage gaps, and compares its counts with
`data/normalized/localization.json` when present. It never invents translations
and is read-only. See `docs/RUST_PHASE_7.md`.

## Validation

`cargo test --manifest-path tools/zeroera/Cargo.toml` runs the contract
conformance suite. The suite uses the `jsonschema` crate as a draft 2020-12
validator, meta-validates every published schema, and validates real CLI
envelopes against the base and operation-specific schemas with an offline
schema registry. No network access is performed during validation.
