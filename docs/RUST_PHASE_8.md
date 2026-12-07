# Rust migration Phase 8 — TypeScript-facing operation runner

Status: complete and read-only (2026-12-07). The runner exists but is not wired
into any SvelteKit route or request path. The TypeScript application remains
fully self-sufficient.

## Scope completed

1. Added `src/lib/server/rust-operations.js`.
   - Whitelists the Rust operations the TypeScript side may invoke.
   - Uses `execFile` with an argument array, never a shell.
   - Enforces a positive timeout and a bounded output buffer.
   - Resolves the binary from `ZEROERA_RUST_BIN` or the release binary path.
   - Returns structured results instead of throwing for ordinary Rust
     failures.
2. Added a lightweight envelope guard.
   - Checks contract version, operation name, operation ID, status, exit code,
     timestamps, arrays, summary object, and error/warning code/message fields.
   - Full JSON Schema validation remains in the Rust contract test suite.
3. Added explicit TypeScript fallback support.
   - A caller may supply `fallback(error)`.
   - The returned result records `source: "typescript-fallback"` and retains the
     Rust error under `rustError`.
   - Fallback is never implicit.
4. Added `tests/rust-operations.test.mjs` with six tests covering valid output,
   failed envelopes, fallback, invalid JSON, invalid contracts, unknown
   operations, missing binaries, and timeouts.

## Evidence

Commands run from the repository root:

```sh
npm run check
node --test tests/rust-operations.test.mjs
npm test
```

Results:

```text
npm run check
  0 errors, 0 warnings

node --test tests/rust-operations.test.mjs
  6 passed, 0 failed

npm test
  41 tests, 40 passed, 0 failed, 1 skipped
  (the skip is the optional source-asset parity test without
   ZEROERA_ASSET_DIR)
```

Structured error codes:

```text
RUST_UNKNOWN_OPERATION
RUST_INVALID_ARGUMENTS
RUST_INVALID_TIMEOUT
RUST_BINARY_MISSING
RUST_TIMEOUT
RUST_OUTPUT_TOO_LARGE
RUST_NO_OUTPUT
RUST_INVALID_JSON
RUST_CONTRACT_INVALID
RUST_OPERATION_FAILED
RUST_UNKNOWN_ERROR
```

## What was not done

- No route, loader, form action, admin endpoint, or UI imports the runner.
- No Rust operation is part of an HTTP request path.
- No retry, circuit breaker, process pool, or binary auto-build was added.
- The runner does not validate operation-specific summaries with the full JSON
  Schema library; Rust contract tests do that.
- No fallback implementation was wired into a page or service.
- No production deployment or browser QA was performed.

The producer-parity gate remains in force. The runner is an integration
foundation, not evidence that Rust can replace the TypeScript data pipeline.

## Next gate

1. Reconcile stale documentation and UI claims with verified current counts.
2. Keep non-destructive UI fixes within the established ZeroERA direction.
3. Complete the separate Nanoka reference analysis before a large-scale
   redesign.
