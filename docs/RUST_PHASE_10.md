# Rust migration Phase 10 — full local verification

Status: local verification complete (2026-12-07). No deployment was performed.

## Scope

1. Rebuilt the adapter-node and Netlify production outputs.
2. Ran the complete local JavaScript, Rust, data, HTTP smoke, and auth smoke
   suites.
3. Re-ran Rust/TypeScript read-model parity and source manifest verification.
4. Recorded the checks that still require a real browser.

## Evidence

Commands run from the repository root:

```sh
npm run check
ZEROERA_ASSET_DIR="/storage/emulated/0/ MyDocuments/Zeroera Asset" npm test
npm run data:validate
npm run build
npm run test:e2e
npm run test:auth
npm run build:netlify
cargo fmt --manifest-path tools/zeroera/Cargo.toml -- --check
cargo clippy --manifest-path tools/zeroera/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path tools/zeroera/Cargo.toml --no-fail-fast
npm run rust:parity
npm run rust:source-verify
```

Results:

```text
npm run check                     0 errors, 0 warnings
npm test                          41 tests with ZEROERA_ASSET_DIR:
                                  41 passed, 0 failed, 0 skipped
npm run data:validate             passed; 2 known warnings
                                  (528 story gaps, 9 unresolved Stage monsters)
npm run build                     passed; adapter-node output generated
npm run test:e2e                  39 HTTP checks passed
npm run test:auth                 9 auth checks passed
npm run build:netlify             passed; Netlify function generated
cargo fmt --check                 passed
cargo clippy --all-targets -D warnings
                                  passed
cargo test                        26 unit + 16 contract tests passed, 0 failed
npm run rust:parity               PASS; no repository files written
npm run rust:source-verify        8/8 files verified; 0 errors
```

Additional Rust operation checks performed earlier in their phases:

```text
inventory            156 tables / 14,286 records; 0 errors; 5 empty-table warnings
schema detect        156 tables / 1,413 field entries / 664 unique field names
source validate      7,581 references checked / 12 unresolved; 0 errors
normalize tables     dry-run 156 tables / 14,286 records; 0 errors
version diff         self-comparison: 14,286 unchanged, 0 changed
assets inventory     36 files / 16 animations / 16 infinite loops / 0 invalid
localization audit   10,237 VI usable / 159 missing; oracle mismatches 0
```

## Not verified

- No browser automation is available in this environment.
- Real animation playback, reduced-motion still fallback, navigation and
  refresh behavior, console errors, and mobile performance were not visually
  verified.
- Production deployment, response headers, ETag behavior, MIME types, and the
  no-immutable-cache rule for `/assets/splash/*` were not checked against a
  deployed host.
- No screenshot or visual-regression comparison was performed.

These remain manual/browser QA items and do not invalidate the local build,
HTTP smoke, auth smoke, or Rust parity results.

## Next gate

Complete the separate Nanoka reference analysis before any large-scale visual
redesign. Non-destructive fixes within the established ZeroERA direction remain
allowed.
