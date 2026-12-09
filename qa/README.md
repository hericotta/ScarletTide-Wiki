# Sisyphus-Deck Autonomous QA

Evidence-based, mostly read-only QA harness for the Sisyphus-Deck / Scarlet Tide SvelteKit app. It uses Playwright against a local staging server, records screenshots/traces, writes Markdown + JSON reports, classifies findings, and prepares a Coding Agent handoff.

> A passing run is evidence about executed checks, **not** proof that the site is bug-free. Read the verdict, blocked areas and limitations in `reports/latest/report.md`.

## Documents

- [QA_RULES.md](QA_RULES.md) — safety contract, forbidden actions, severity, status semantics.
- [TEST_PLAN.md](TEST_PLAN.md) — scope, strategy, coverage matrix, risks.
- [TEST_CASES.md](TEST_CASES.md) — generated catalog of all 59 static cases.
- [AGENT_WORKFLOW.md](AGENT_WORKFLOW.md) — triage, fix and regression handoff for coding agents.

## What is included

- **UI discovery**: capped BFS over representative list/detail/admin-login routes; desktop and mobile passes; DOM, link, image, heading, control-name, overflow, duplicate-ID and obscuring checks.
- **Functional suites**:
  - `navigation` — shell, sidebar, skip link, 404, breadcrumbs, collapse persistence, `/` shortcut.
  - `search` — known result, type filter, empty state, pagination, form/reset.
  - `modules` — characters, equipment, items, source items, enemies, story, database, drops, recipes, skills, tidemarks, buffs.
  - `details` — detail controls, relationships, raw fields, invalid IDs, range controls.
  - `responsive` — mobile navigation and overflow.
  - `i18n` — default `vi`, English switch/persistence, `zh-Hans`, invalid locale, safe redirect.
  - `accessibility` — accessible names, one H1, unique IDs, image alt text, obscured controls.
- **API/security suites**: raw JSON, ETag/304, 404, security headers, static assets, admin auth gate, invalid password, unauthenticated dry-run rejection.
- **Production probe**: read-only HTTPS availability check with DNS resolution, HTML delivery, important public routes, the raw-table API, and compiled CSS/JS asset delivery. It records latency and classifies 5xx/network failures as infrastructure blockers while treating a 404 or malformed 200 response as an application failure. It does not authenticate, crawl deeply, write or stress test.
- **Bug classifier**: deterministic fingerprints, P0–P4 severity, confirmed vs potential, test-failure triage, deduplication and agent tasks.
- **Reports**: `report.md`, `bugs.json`, `test-results.json`, `coverage.json`, `discovery.json`, `production-probe.json`, screenshots, traces and logs.

## Prerequisites

### Local staging (all functional suites)

From the repository root:

```bash
cd ~/ScarletTide-Wiki
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 3010
```

For admin safety tests with the local auth configuration, load the local env file without printing it:

```bash
cd ~/ScarletTide-Wiki
node --env-file=.env node_modules/vite/bin/vite.js --host 127.0.0.1 --port 3010
```

Do **not** read or paste `.env` contents. If auth is not configured, `ADM-002`/`ADM-003` are skipped honestly.

> Use a dedicated port and verify the server is serving the current repository. A port can be owned by another worktree or tunnel; the page can look valid but be stale. Set `QA_BASE_URL` explicitly.

### Browser on Termux/Android

The bundled Playwright Chromium is not used on Termux. Install the Termux Chromium package once:

```bash
pkg install x11-repo
pkg install chromium
```

Start the headless shell with a dedicated profile and CDP port:

```bash
headless_shell \
  --no-sandbox --disable-gpu --disable-dev-shm-usage \
  --remote-debugging-address=127.0.0.1 --remote-debugging-port=9222 \
  --user-data-dir="$HOME/.cache/qa-chromium" about:blank &
```

The harness connects to `http://127.0.0.1:9222` by default. `qa/scripts/patch-playwright-termux.mjs` runs as a `postinstall` shim so Playwright accepts Termux/Android as a Linux-like platform. It does not patch application source.

### Install QA dependencies

```bash
cd ~/ScarletTide-Wiki/qa
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install
```

CI workflow: `.github/workflows/qa.yml` runs on pull requests targeting `main`, pushes to `main`, manual dispatch and a daily schedule. The local job runs type checks, normalized-data build/validation, unit/integration tests, the production build and the QA suite; a separate read-only production probe runs outside pull requests. It uploads reports as artifacts and never commits, pushes or deploys. Concurrency cancels an older QA run when a newer commit arrives.

On Linux/CI, use Playwright's Chromium instead:

```bash
cd qa
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci
npx playwright install --with-deps chromium
QA_CDP_URL=0 ...
```

## Run

```bash
cd ~/ScarletTide-Wiki/qa

# Browser/CDP smoke check only
QA_BASE_URL=http://127.0.0.1:3010 npm run qa:smoke-browser

# Catalog only
node run-qa.mjs --list-tests

# Full local run: discovery + all static tests + production probe
QA_BASE_URL=http://127.0.0.1:3010 node run-qa.mjs --suite=all

# Local only, no discovery/production
QA_BASE_URL=http://127.0.0.1:3010 node run-qa.mjs --suite=all --no-discovery --no-production

# Targeted triage/regression (skips discovery and production by default)
QA_BASE_URL=http://127.0.0.1:3010 node run-qa.mjs --ids=DET-002,DET-007

# Individual suites
QA_BASE_URL=http://127.0.0.1:3010 node run-qa.mjs --suite=functional
QA_BASE_URL=http://127.0.0.1:3010 node run-qa.mjs --suite=api
QA_BASE_URL=http://127.0.0.1:3010 node run-qa.mjs --suite=admin
QA_BASE_URL=http://127.0.0.1:3010 node run-qa.mjs --suite=discovery --max-pages=34
QA_BASE_URL=http://127.0.0.1:3010 node run-qa.mjs --suite=regression

# Read-only production availability probe (DNS, routes, API, CSS/JS)
node run-qa.mjs --suite=production --target=production

# Equipment performance budget
node run-qa.mjs --ids=PERF-001

# Visual baselines (platform-specific; explicit suite, not part of the default "all" run)
QA_VISUAL_UPDATE=1 node run-qa.mjs --suite=visual   # approve/create baselines
node run-qa.mjs --suite=visual                      # compare

# Controlled failure drill: expect NAV-001 to FAIL, then rerun it to recover
QA_BASE_URL=http://127.0.0.1:3010 QA_FORCE_FAIL=NAV-001 node run-qa.mjs --suite=functional --ids=NAV-001
QA_BASE_URL=http://127.0.0.1:3010 node run-qa.mjs --suite=functional --ids=NAV-001

# Generate a coding-agent handoff from the latest (or a specific) report
npm run qa:handoff
node scripts/agent-handoff.mjs reports/runs/<run-id>
```

Visual baselines live under `qa/baselines/visual/<platform>/`; Termux baselines are not valid for a different renderer, so the visual suite is deliberately explicit. CI still runs layout/overflow/asset discovery and all functional checks.

`QA_FORCE_FAIL` is an opt-in drill switch. It never affects a normal run and is not set in CI unless the manual `run_failure_drill` input is selected.

Useful flags: `--base-url`, `--locale`, `--max-pages`, `--timeout`, `--tags`, `--no-discovery`, `--no-production`, `--skip-preflight`, `--list-tests`, `--help`.

Production target is intentionally limited to the read-only availability probe. Full functional/admin testing must run against local staging or an approved test environment.

## Reports

Every run writes:

```text
qa/reports/runs/<UTC timestamp>/
  report.md
  bugs.json
  test-results.json
  coverage.json
  discovery.json
  production-probe.json
  environment.json
  git-state.json
  bugs.md
  screenshots/
  traces/
  logs/qa.log
```

`qa/reports/latest/` mirrors the most recent run. Generated reports/evidence are disposable; source changes are not.

## Status and exit codes

- `passed` — executed expectation met.
- `failed` — expectation failed; triage as product bug, test defect or environment issue.
- `skipped` — precondition did not apply.
- `blocked` — external dependency/permission/environment unavailable.
- `not tested` — no test exists or the safety contract prohibits execution.

Exit codes: `0` executed checks passed; `1` failed test or confirmed P0/P1 bug; `2` target/preflight blocked or fatal harness error. A production 502/timeout is recorded as a blocker, not hidden.

## Termux and CI differences

| Local Termux | CI/Linux |
| --- | --- |
| Connects to system `headless_shell` over CDP 9222. | Sets `QA_CDP_URL=0` and launches Playwright Chromium. |
| Uses the Termux postinstall shim. | Shim is harmless; Playwright Chromium is installed normally. |
| Uses a local Vite dev server on a dedicated port. | Builds normalized data, runs a production preview, starts QA. |

## Known limitations

- Authenticated admin CRUD, production writes, uploads/imports, real accounts and stress testing are **not tested** and must remain blocked.
- Visual checks are heuristic, not pixel-perfect WCAG or visual regression.
- Only Chromium is exercised. Cross-browser coverage is not implemented.
- Public production availability is external to the repository. A 502/timeout is recorded honestly and must not trigger deployment or tunnel changes without approval.
- Passing tests never justify a “bug-free” claim.

## Safety

Read [QA_RULES.md](QA_RULES.md) before running or fixing anything. Do not commit, push, deploy, run migrations, change auth/permissions, use real credentials or mutate production data without explicit user approval.
