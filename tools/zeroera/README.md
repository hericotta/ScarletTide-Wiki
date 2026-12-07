# zeroera

Local-first Rust CLI for data-intensive ZeroERA operations.

## Phase 1 scope

This workspace is intentionally isolated from the current SvelteKit build. It
currently provides only the read-only `source verify` operation:

- Reads `data/source/SHA256SUMS` and `data/secondary/SHA256SUMS`.
- Verifies every listed file with SHA-256.
- Emits the versioned `contracts/v1` operation envelope as JSON on stdout.
- Writes an operation report only when `--report PATH` is explicitly supplied.
- Never rewrites source data, normalized JSON, static assets, or the TypeScript
  application.

The existing `npm run data:build`, `npm run data:validate`, and
`npm run assets:validate` implementations remain the active workflow.

## Build and test

```sh
cargo build --manifest-path tools/zeroera/Cargo.toml
cargo test --manifest-path tools/zeroera/Cargo.toml
```

The workspace requires Rust 1.85 or newer. The current Termux toolchain is
Rust 1.100.1 with Cargo 1.100.1.

## Run

```sh
cargo run --manifest-path tools/zeroera/Cargo.toml -- source verify
```

Use `--root PATH` when running from another directory. The default root is the
current working directory. `--report PATH` writes the same envelope to a report
file in addition to stdout.

Exit codes:

| Code | Meaning |
| --- | --- |
| `0` | All listed files verified, or only warnings were found. |
| `1` | One or more source files were missing, unreadable, or mismatched. |
| `2` | CLI usage error. |

## Notes

- `data/source/SHA256SUMS` paths are repository-relative.
- `data/secondary/SHA256SUMS` paths are relative to `data/secondary`.
- Manifest paths are rejected if they are absolute or contain `..`.
- The CLI does not download or upload data.
- The CLI does not require network access after Cargo dependencies have been
  fetched and the binary has been built.
