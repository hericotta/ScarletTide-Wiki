# Rust migration Phase 5 — version diff and Beta-safe comparison

Status: complete and read-only (2026-12-07). No source version was modified, and
the TypeScript pipeline remains authoritative for normalized domain data.

## Scope completed

1. Added `zeroera version diff --base PATH --target PATH`.
   - Each path may be a repository root containing
     `data/source/game-tables/ScarletTide-ZeroEra-GameTables` or a direct
     directory of JSON tables.
   - Tables are matched by name and records by exact `ID`/`id`/`Key`/`key`.
   - Records are compared by a canonical SHA-256 of their complete JSON value,
     independent of object key order.
2. Added conservative Beta handling.
   - A record present only in the base is `missingInTarget`, not `removed`, by
     default.
   - A record present only in the target is an unverified addition, not
     `added`, by default.
   - A table present only in the base is `incompleteTable`, not removed, by
     default.
   - Only explicit `--base-complete` and `--target-complete` flags permit
     `added`/`removed` classification.
   - A snapshot with any read or parse error is always treated as incomplete,
     even if a completeness flag was supplied.
3. Added table-level safeguards.
   - Tables without an exact identity field are reported as `unkeyed`.
   - Tables with duplicate IDs are reported as `duplicateIds`.
   - Rows without the selected identity field are reported as `unkeyedRows`.
   - These cases are never silently matched by row position.
4. Added `contracts/v1/version-diff.schema.json` without changing the v1
   envelope or existing operation contracts.
5. Added `npm run rust:version-diff` (pass operation arguments after `--`).

## Evidence

Commands run from the repository root:

```sh
cargo fmt --manifest-path tools/zeroera/Cargo.toml -- --check
cargo clippy --manifest-path tools/zeroera/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path tools/zeroera/Cargo.toml --no-fail-fast
cargo run --quiet --manifest-path tools/zeroera/Cargo.toml -- version diff --base . --target .
```

Results:

```text
cargo fmt --check                  passed
cargo clippy --all-targets -D warnings
                                   passed
cargo test                         22 unit + 14 contract tests passed, 0 failed
```

Self-comparison of the repository source snapshot:

```text
operation: version.diff
status: ok
exitCode: 0
base tables: 156
target tables: 156
base records: 14,286
target records: 14,286
tables: 156
tablesAdded: 0
tablesRemoved: 0
tablesIncomplete: 0
tablesUnkeyed: 0
tablesWithDuplicateIds: 0
recordsAdded: 0
recordsRemoved: 0
recordsChanged: 0
recordsUnchanged: 14,286
recordsMissingInTarget: 0
recordsUnverifiedAdditions: 0
errors: 0
warnings: 0
```

Fixture coverage proves the conservative default and the explicit-complete
path:

```text
default: missing table -> incompleteTable
         base-only record -> missingInTarget
         target-only record -> unverifiedAddition
--base-complete --target-complete:
         base-only record -> removed
         target-only record -> added
         base-only table -> removedTable
         target-only table -> addedTable
```

## What was not done

- No historical snapshot store or Beta import workflow was created. Snapshots
  remain ordinary directories supplied by the user.
- No automatic completeness detection exists. Completeness is an explicit
  assertion, and malformed snapshots always override it.
- No ZIP/archive extraction was added.
- No three-way merge, conflict resolution, or automatic data replacement was
  added.
- No TypeScript route or loader consumes the diff.

## Next gate

1. Add read-only asset inventory, metadata inspection, and manifest validation.
2. Never overwrite, delete, or rename original assets.
3. Store derivatives separately and verify animation frames, timing,
   transparency, and loop metadata.
