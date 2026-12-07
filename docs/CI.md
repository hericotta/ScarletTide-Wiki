# ZeroERA GitHub Actions CI

Date: 2026-12-08
Workflow: `.github/workflows/ci.yml`

## Audit

- Existing workflows:
  - `dev/zeroera-hosting`: `.github/workflows/crowdin-sync.yml`
  - `main`: `.github/workflows/jekyll-gh-pages.yml`
- No general CI workflow existed.
- `package-lock.json` uses lockfile version 3.
- Local Node is v24; `@types/node` is v24.
- Rust workspace: `tools/zeroera`, edition 2024, minimum Rust 1.85.
- No lint script exists in `package.json`.

## Triggers

- Pull requests targeting `main`.
- Pull requests targeting `dev/zeroera-hosting`.
- Pushes to `dev/zeroera-hosting`.
- Manual `workflow_dispatch`.

The workflow does not deploy or publish anything.

## Jobs

### Node checks

- `actions/checkout` v7.0.1, pinned to a full SHA.
- `actions/setup-node` v7.2.0, Node 24, npm cache, pinned to a full SHA.
- `npm ci`.
- `npm run check`.
- `npm run test:crowdin`.
- Eight self-contained Node test files.
- `npm run build`.

### Rust checks

- Rust stable via `dtolnay/rust-toolchain`, pinned to a full SHA.
- Cargo registry and target cache via `actions/cache` v6.1.0, pinned to a full SHA.
- `cargo test` with documented exclusions.

## Checks verified in a clean checkout

A clean `git archive` checkout was used, with no normalized data, `.env`, runtime
files or `node_modules`.

```text
npm ci                 PASS
npm run check          PASS (0 errors, 0 warnings)
npm run test:crowdin   PASS
self-contained tests   38 passed, 0 failed
npm run build          PASS
Rust safe subset       39 passed, 0 failed
```

Rust safe subset excludes three environment-dependent tests.

## Excluded checks and reasons

| Check | Reason |
| --- | --- |
| `npm test` | `data.test.mjs` and `translations.test.mjs` require generated `data/normalized`, which is not tracked. |
| `npm run data:validate` | Requires generated `data/normalized`. |
| `npm run skills:validate` | Requires generated `data/normalized`. |
| `npm run rust:parity` | Requires generated `data/normalized`. |
| `rust:test` as-is | One unit test and two contract tests require an untracked secondary localization file; the asset contract test also needs an untracked manifest and currently finds CRC errors in tracked splash files. |
| Lint | No lint script or configured linter exists. |
| `test:e2e` / `test:auth` | Not part of the requested CI set; they need a built server and generated data. |

These are not reported as passing. The workflow runs only the verified safe
subsets.

## Security

- Top-level permission: `contents: read`.
- No secrets are referenced.
- No Crowdin token is exposed.
- No artifacts are uploaded.
- No `pull_request_target` workflow is used.
- Third-party actions are pinned to full commit SHAs.
- Concurrency cancels superseded runs.
- Jobs have 20-minute timeouts.

## Required status checks for the `main` Ruleset

The jobs are `node-checks` (display name `Node checks`) and `rust-checks`
(display name `Rust checks`).

**Exact Ruleset check names must be copied from the first successful GitHub
Actions run.** They are not guessed here. After the workflow is pushed and has
run once:

1. Open the workflow run and copy the exact check names.
2. Open Repository Settings → Rules → Rulesets → `main`.
3. Enable **Require status checks to pass**.
4. Add both exact CI check names.
5. Keep the existing review and merge requirements.

Rulesets are not changed automatically.

## Remaining manual steps

1. Commit the workflow on `dev/zeroera-hosting` (done locally).
2. Push the branch (not performed).
3. Run the workflow manually once.
4. Confirm the exact Ruleset check names from that run.
5. Enable the checks in the `main` Ruleset.

## GitHub Actions limits

Scheduled workflows are not relevant to this CI workflow. Pull-request and push
runs consume normal Actions minutes, are queued during high demand, and can be
cancelled by the concurrency group when a newer commit arrives.
