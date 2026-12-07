# zeroera

Local-first Rust CLI for data-intensive ZeroERA operations.

## Scope

This workspace is intentionally isolated from the current SvelteKit build. It
currently provides read-only operations only:

- `source verify`: reads `data/source/SHA256SUMS` and
  `data/secondary/SHA256SUMS`, verifies every listed file with SHA-256, and can
  write an operation report only when `--report PATH` is explicitly supplied.
- `inventory`: reads the 156 source tables and existing `data/normalized/*.json`
  artifacts, emits SHA-256 fingerprints and table metadata, and never writes a
  report or project data.
- `schema detect`: reads every extracted source table and infers field presence,
  nullability, JSON types, array item types, object keys, nesting depth, exact
  ID fields, duplicate IDs, and ID uniqueness. It is read-only and has no report
  option.
- `source validate`: adds explicit source-table referential checks to the
  structural checks. Unresolved references are reported as warnings; malformed
  source files are errors. It is read-only.
- `normalize tables`: plans a lossless canonical copy of every source table.
  Without `--out` it is a dry-run. With `--out PATH` it writes to a new staging
  directory plus a manifest, and refuses the repository root, `data/source`,
  `data/normalized`, and `.git`.
- `version diff`: compares two source snapshots by table and exact ID. Missing
  records and tables are classified as missing/incomplete unless the relevant
  snapshot is explicitly declared complete.
- `assets inventory`: scans `static`, inspects PNG/WebP/SVG container metadata,
  and validates an optional asset manifest and original-source hashes. It never
  modifies assets.
- `localization audit`: recomputes the VI/EN source layers with the documented
  precedence, reports missing coverage, and compares counts with the existing
  normalized localization artifact when available. It never machine-translates
  or writes text.
- Emits the versioned `contracts/v1` operation envelope as JSON on stdout.
- Never rewrites source data, normalized JSON, static assets, or the TypeScript
  application.

The existing `npm run data:build`, `npm run data:validate`, and
`npm run assets:validate` implementations remain the active workflow.

## Build and test

```sh
cargo build --manifest-path tools/zeroera/Cargo.toml
cargo test --manifest-path tools/zeroera/Cargo.toml
```

The contract tests use the `jsonschema` crate as a draft 2020-12 validator. The
validator registry is offline; no schema or data is fetched at test time.

The workspace requires Rust 1.85 or newer. The current Termux toolchain is
Rust 1.100.1 with Cargo 1.100.1.

## Run

```sh
cargo run --manifest-path tools/zeroera/Cargo.toml -- source verify
cargo run --manifest-path tools/zeroera/Cargo.toml -- inventory
cargo run --manifest-path tools/zeroera/Cargo.toml -- schema detect
cargo run --manifest-path tools/zeroera/Cargo.toml -- source validate
cargo run --manifest-path tools/zeroera/Cargo.toml -- normalize tables
cargo run --manifest-path tools/zeroera/Cargo.toml -- normalize tables --out /data/data/com.termux/files/usr/tmp/opencode/zeroera-normalized
cargo run --manifest-path tools/zeroera/Cargo.toml -- version diff --base . --target .
cargo run --manifest-path tools/zeroera/Cargo.toml -- assets inventory --manifest docs/asset-manifest.json
cargo run --manifest-path tools/zeroera/Cargo.toml -- assets inventory --manifest docs/asset-manifest.json --source "/storage/emulated/0/ MyDocuments/Zeroera Asset"
cargo run --manifest-path tools/zeroera/Cargo.toml -- localization audit
```

Use `--root PATH` when running from another directory. The default root is the
current working directory. `source verify --report PATH` writes the same
envelope to a report file in addition to stdout. `inventory`, `schema detect`,
and `source validate` have no report option because they are strictly
read-only. `normalize tables` writes only when `--out PATH` is supplied; the
path is resolved from the current working directory and must not already
exist.

Exit codes:

| Code | Meaning |
| --- | --- |
| `0` | Operation completed, or only warnings were found. |
| `1` | One or more required files were missing, unreadable, or malformed. |
| `2` | CLI usage error. |

## Parity tests

From the repository root:

```sh
npm run rust:parity
```

This runs the Rust inventory and compares:

- The Rust-emitted source table index with the TypeScript-generated
  `data/normalized/tables-index.json`.
- Source table and record counts with `data/normalized/meta.json`.
- Normalized file SHA-256 values, byte sizes, root types, and counts with the
  on-disk TypeScript outputs.
- Entity counts with `meta.json` where a normalized file has a corresponding
  count.
- Empty-table warnings with `meta.json`.

The parity harness is read-only. It does not rebuild normalized data. It
verifies the current TypeScript artifacts; it does not yet prove that Rust can
produce every normalized entity file. That producer-parity gap blocks any
future data integration.

## Notes

- `data/source/SHA256SUMS` paths are repository-relative.
- `data/secondary/SHA256SUMS` paths are relative to `data/secondary`.
- Manifest paths are rejected if they are absolute or contain `..`.
- The source table inventory mirrors the TypeScript `tables-index.json` fields,
  including first-seen field order and JavaScript-style ID stringification.
- Schema detection uses exact identifier names only (`ID`, `id`, `Key`, `key`);
  it does not guess a primary key from arbitrary field names or values.
- Mixed-type detection treats integers and non-integral numbers as the same
  numeric family.
- Referential validation uses explicit table/field pairs only. Missing source or
  target tables cause the relation to be skipped and counted in
  `relationsSkipped`; it is not treated as a resolved relation.
- The normalization staging copy preserves row order and complete row objects,
  including unknown fields. Object key order and whitespace are canonicalized,
  so its SHA-256 differs from the source file hash. The manifest records both
  hashes.
- Normalization never targets `data/source`, `data/normalized`, `.git`, or the
  repository root, and it never overwrites an existing output directory.
- Version diff never writes to either snapshot. A missing table or record is
  not called a deletion unless the user explicitly marks the target snapshot
  complete. A record only in the target is an unverified addition unless the
  base is explicitly marked complete.
- Asset inventory validates container structure and metadata, not decoded
  pixels. PNG chunk CRCs, IEND presence, WebP RIFF/chunk bounds, animation frame
  counts, durations, alpha flags, and loop counts are checked. SVG inspection is
  limited to the root element and dimensions.
- `--manifest` and `--source` are resolved relative to `--root` unless absolute.
  The source directory is only read when supplied and never modified.
- Localization precedence is Crowdin, secondary text, exact Crowdin reuse,
  legacy TextMap, then exact legacy reuse. Missing text falls back to Chinese at
  display time; the audit never substitutes machine translation.
- The localization audit's story-gap count reads the existing TypeScript story
  projection when present. It does not yet produce story records independently.
- The CLI does not download or upload data.
- The CLI does not require network access after Cargo dependencies have been
  fetched and the binary has been built.
