# Rust migration Phase 4 — source validation and non-destructive normalization

Status: complete and read-only by default (2026-12-07). The TypeScript pipeline
remains the only producer of normalized domain entities. No TypeScript code
consumes Rust output, and no data integration or cutover was performed.

## Scope completed

1. Added a shared read-only source-table importer.
   - Loads every extracted JSON table into memory.
   - Preserves complete row objects, including unknown fields and nested data.
   - Records per-file SHA-256 values, byte sizes, and input paths.
   - Never writes to the source tree.
2. Added `zeroera source validate [--root PATH]`.
   - Runs the Phase 3 structural checks.
   - Adds explicit referential checks for 17 table/field relationships.
   - Reports unresolved references as warnings with examples; it does not
     silently correct or delete records.
   - Skips a relation when its source or target table is absent and counts it
     in `relationsSkipped`.
3. Added `zeroera normalize tables [--root PATH] [--out PATH]`.
   - Without `--out`, it is a read-only dry-run that emits the planned files,
     source hashes, normalized hashes, and byte counts.
   - With `--out`, it writes a canonical, lossless copy of every source table
     plus `normalization-manifest.json`.
   - It preserves row order and all row fields. Object key order and whitespace
     are canonicalized, so normalized SHA-256 values intentionally differ from
     source file hashes; the manifest records both.
   - It requires a new output directory and refuses the repository root,
     `data/source`, `data/normalized`, and `.git`.
   - It stages writes in a temporary sibling directory and renames only after
     all files and the manifest are written.
4. Added contracts:
   - `contracts/v1/source-validate.schema.json`
   - `contracts/v1/normalize-tables.schema.json`
   - The v1 envelope and existing operation contracts were not changed.
5. Added `npm run rust:source-validate` and
   `npm run rust:normalize-tables`.

## Evidence

Commands run from the repository root:

```sh
cargo fmt --manifest-path tools/zeroera/Cargo.toml -- --check
cargo clippy --manifest-path tools/zeroera/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path tools/zeroera/Cargo.toml --no-fail-fast
npm run rust:source-validate
npm run rust:normalize-tables
npm run rust:parity
```

Results:

```text
cargo fmt --check                  passed
cargo clippy --all-targets -D warnings
                                   passed
cargo test                         20 unit + 12 contract tests passed, 0 failed
```

Real repository validation:

```text
operation: source.validate
status: warning
exitCode: 0
tables: 156
records: 14,286
total bytes: 5,928,775
empty tables: Activity, Blueprint, EquipLevelUP, SkinVoice, VoiceFestival
structural errors: 0
structural warnings: 5
relations checked: 7,581
relations unresolved: 12
relations skipped: 0
warnings: 7 (5 empty tables + 2 unresolved-reference groups)
errors: 0
```

Unresolved references:

```text
stage-monster-preview: 9 of 259
drop-pool:             3 of 307
all other relations:   0
```

The 9 unresolved `Stage.MonsterPreview` values are the known source gap. The
3 unresolved `Drop.DropPoolIds` values are also reported rather than hidden;
the existing TypeScript validator does not check that relation.

Normalization dry-run:

```text
operation: normalize.tables
status: ok
mode: dry-run
written: false
tables: 156
records: 14,286
source bytes: 5,928,775
normalized bytes: 6,573,572
planned files: 156
outputs: 0
errors: 0
warnings: 0
```

The staging-write test wrote 156 table files plus the manifest to a temporary
directory, verified the rows and unknown fields after re-reading, and verified
the original source bytes were unchanged. The temporary output was then
removed by the test.

## What was not done

- Rust still does not produce the 16 TypeScript domain artifacts:
  `characters.json`, `skills.json`, `equipment.json`, `items.json`,
  `source-items.json`, `enemies.json`, `buffs.json`, `drops.json`,
  `recipes.json`, `stages.json`, `story.json`, `search-index.json`,
  `localization.json`, `tide-scars.json`, `meta.json`, or `tables-index.json`.
- No localization layering, item identity resolution, story projection, or
  search document generation was ported.
- No ZIP/archive import inspection was added; the existing TypeScript admin
  dry-run remains authoritative for uploaded archives.
- No TypeScript route, loader, or UI reads Rust output.
- The normalization staging format is a Rust-owned canonical source-table copy,
  not a drop-in replacement for `data/normalized`.

The Phase 2 producer-parity gate remains in force: Rust must generate every
normalized entity artifact semantically identically to the TypeScript pipeline,
and the result must be reviewed, before any data integration.

## Next gate

1. Add a read-only version diff that classifies added, removed, and changed
   records by table and identity.
2. Treat incomplete or malformed snapshots as incomplete, never as deletions.
3. Keep Beta and historical source versions as separate snapshots.
