# Rust migration Phase 1 — toolchain, contracts, and read-only verification

Status: complete for the approved Phase 1 scope (2026-12-07).

Phase 1 did not replace any TypeScript workflow. It adds an isolated Rust CLI,
versioned cross-language contracts, and one read-only operation that verifies
the existing source manifests.

## Scope completed

- Installed and verified the Termux Rust toolchain:
  - `rustc 1.100.1 (20ddd0171 2026-11-25)`
  - `cargo 1.100.1 (3acc79c0c 2026-11-05)`
  - `rustfmt 1.11.0`
  - `clippy 0.1.100`
- Added the Rust workspace at `tools/zeroera/`.
- Added versioned contracts under `contracts/v1/`.
- Implemented `zeroera source verify`.
- Added npm-facing commands for the Rust workspace.
- Confirmed the CLI reads both source manifests and verifies all eight listed
  files without modifying project data.
- Confirmed the failure path with a temporary wrong-hash fixture: structured
  `SOURCE_HASH_MISMATCH`, `status: failed`, `exitCode: 1`.
- Added `tools/zeroera/.gitignore` for `/target/`; build output is not tracked.

## Workspace

```text
contracts/
  README.md
  v1/
    operation-envelope.schema.json
    source-verify.schema.json
tools/zeroera/
  Cargo.toml
  Cargo.lock
  README.md
  src/
    main.rs
    contract.rs
    source_verify.rs
    sums.rs
    time.rs
```

## Commands

From the repository root:

```sh
npm run rust:build
npm run rust:test
npm run rust:source-verify
```

Direct Cargo equivalents:

```sh
cargo build --release --manifest-path tools/zeroera/Cargo.toml
cargo test --manifest-path tools/zeroera/Cargo.toml
cargo run --quiet --manifest-path tools/zeroera/Cargo.toml -- source verify
```

Optional report:

```sh
cargo run --quiet --manifest-path tools/zeroera/Cargo.toml -- \
  source verify \
  --root . \
  --report /data/data/com.termux/files/usr/tmp/opencode/source-verify.json
```

The report contains the same envelope as stdout, including its own report
location. A report is never written unless `--report` is supplied.

## Operation behavior

`source.verify`:

1. Reads `data/source/SHA256SUMS` and `data/secondary/SHA256SUMS`.
2. Treats primary-manifest paths as repository-relative.
3. Treats secondary-manifest paths as relative to `data/secondary`.
4. Rejects absolute paths and `..` components.
5. Computes SHA-256 for each listed file.
6. Reports missing files, unreadable files, parse errors, unsafe paths, and
   hash mismatches as structured issues.
7. Emits the v1 operation envelope as JSON on stdout.

Exit codes:

| Code | Meaning |
| --- | --- |
| `0` | Verified, or only warnings. |
| `1` | Missing, unreadable, or mismatched source data. |
| `2` | CLI usage error. |

## Verification evidence

```text
cargo fmt --check
  passed

cargo clippy --all-targets -- -D warnings
  passed

cargo test
  10 passed, 0 failed

npm run rust:source-verify
  status: ok
  exitCode: 0
  manifests: 2
  entries: 8
  verified: 8
  missing: 0
  mismatched: 0
  errors: 0
  warnings: 0

temporary mismatch fixture
  status: failed
  exitCode: 1
  code: SOURCE_HASH_MISMATCH
```

The contract schema files parse as JSON. A full draft 2020-12 validator is not
installed in this environment; adding one and validating the emitted envelopes
against the published schemas is a Phase 2 gate before TypeScript begins
consuming Rust output.

## Safety boundaries

- No source, secondary, normalized, static, or TypeScript file was rewritten by
  the Rust operation.
- No asset was copied, moved, renamed, deleted, or uploaded.
- No Rust HTTP service, WASM module, FFI bridge, or native Node addon exists.
- `npm run data:build`, `npm run data:validate`, and the current SvelteKit build
  remain unchanged and authoritative.
- The Rust CLI is not in the Netlify build path and is not required at runtime.
- Network access was used only to install the toolchain and fetch Cargo
  dependencies. The verifier itself performs no network access.

## Not started

- Rust normalization or search-index generation.
- TypeScript consumption of Rust output.
- Rust asset auditing or derivative orchestration.
- SQLite or any database.
- Deployment-toolchain changes.
- Any migration cutover.

Phase 2 requires separate approval and should begin with contract validation,
a read-only Rust inventory command, and semantic parity tests against the
existing TypeScript implementation.

## Phase 2 update

Phase 2 was approved and completed separately in the working tree on
2026-12-07. It added a full draft 2020-12 schema validator to the test suite, the
read-only `inventory` operation, and the TypeScript parity harness. See
`docs/RUST_PHASE_2.md`. The Phase 1 statements above remain the historical
record of what Phase 1 itself verified; the Phase 2 results do not retroactively
change the Phase 1 commit.
