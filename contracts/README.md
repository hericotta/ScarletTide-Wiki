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

## Validation

`cargo test --manifest-path tools/zeroera/Cargo.toml` runs the contract
conformance suite. The suite uses the `jsonschema` crate as a draft 2020-12
validator, meta-validates every published schema, and validates real CLI
envelopes against the base and operation-specific schemas with an offline
schema registry. No network access is performed during validation.
