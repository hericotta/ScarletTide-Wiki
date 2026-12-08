# QA Rules — Sisyphus-Deck

These rules are mandatory for every QA run, coding-agent handoff and fix. Safety and evidence quality take precedence over test count.

## 1. Safety contract

- QA is **read-only against production**. Never write, delete, upload, import, migrate, invite, create accounts, change auth/permissions, or run stress/load tests against production.
- Functional UI and admin tests run only against local staging or an approved test environment.
- Never use real credentials, real accounts, production admin sessions, `.env` values or `.runtime/admin-password.txt` in tests or reports.
- The only admin checks allowed are:
  - inspect the unauthenticated login surface;
  - submit a deliberately invalid password to verify rejection;
  - verify an unauthenticated dry-run action is rejected.
- Never test authenticated admin CRUD, production data mutation, uploads/imports, real-account flows or permission changes without explicit user approval and a dedicated non-production environment.
- Do not expose secrets, cookies, tokens, API keys, environment values or local secret paths in reports, screenshots, traces, logs, Git or chat.
- Do not claim the site is bug-free because automated checks passed. Report scope and unverified areas explicitly.

## 2. Forbidden Git and destructive actions

Never run these without explicit user approval:

```text
git reset --hard
git clean -fd
git checkout -- .
git restore .
git stash
git pull
git merge
git commit
git push
```

Also forbidden without approval:

- deleting or overwriting existing source files;
- changing production data or running migrations;
- changing authentication, permissions, hosting, DNS or domains;
- sending project data externally;
- force-pushing, rewriting history or creating a PR.

Before any change, verify and record:

```bash
git remote -v
git branch --show-current
git status --short --branch
```

Preserve existing modified and untracked files. Back up source before risky work. QA-generated reports may be regenerated and are not source authority.

## 3. Test environment policy

| Target | Allowed |
| --- | --- |
| Local staging (`http://127.0.0.1:<port>`) | Full read-only functional, API, admin safety, accessibility, responsive and discovery suites. |
| Approved test/staging host | Same as local, only with explicit approval and no production data. |
| Production | Read-only HTTP availability probe only (`--suite=production --target=production`). No browser writes, admin login attempts, crawls deeper than the configured cap, or stress tests. |
| Real accounts / authenticated admin | Blocked unless explicitly approved in a dedicated non-production environment. |

The public production target is read-only. If it returns 502/503/timeout, record a blocker; do not attempt deployment, tunnel recovery or hosting changes without approval.

## 4. Execution limits

- Respect `config.crawl.maxPages` (default 34), `config.crawl.maxDepth` (default 2) and `config.crawl.delayMs` (default 300 ms).
- HTTP requests use timeouts and a small retry count; production probes must stop after the first failed root request.
- Tests run sequentially. Do not parallelize browser mutations or admin probes.
- A failing suite must not prevent later suites from running. The orchestrator records failures and continues.
- Never loop indefinitely on redirects, pagination or retries. Use the configured caps.

## 5. Status semantics

Use these statuses exactly:

| Status | Meaning |
| --- | --- |
| **Confirmed bug** | Reproduced with direct evidence (DOM, HTTP, console, network or deterministic assertion) and recorded as a bug. |
| **Potential bug** | Observed anomaly with incomplete impact or reproduction; requires human triage. |
| **Test failed** | An automated expectation failed. Triage as product bug, test defect or environment issue before attributing it to the app. |
| **Test skipped** | Intentionally not executed because a precondition does not apply. |
| **Test blocked** | Could not execute because an external dependency, permission or environment is unavailable. |
| **Not tested** | No automated test exists or the safety contract prohibits execution. |

A discovery page marked `passed` means no confirmed anomaly was recorded, not that the page has no defects.

## 6. Severity

| Severity | Use for |
| --- | --- |
| P0 | Auth bypass, data loss/corruption, remote code execution, exposed secret, destructive production impact. |
| P1 | Core flow broken, widespread 5xx, production unavailable, security control missing, login/session failure. |
| P2 | Important feature broken or significantly degraded, broken link/asset affecting a main flow. |
| P3 | Minor UX, layout, accessibility or content defect with a workaround. |
| P4 | Cosmetic or low-impact issue that does not block use. |

Severity is a triage hint. A test failure is not automatically a P0/P1 product bug.

## 7. Bug classification and evidence

- Every bug needs a deterministic fingerprint, a title, severity, category, status, confidence, affected path(s), reproduction steps, expected/actual, and evidence links.
- Deduplicate findings by type + normalized path/selector/detail. Keep an occurrence list.
- Test failures are `test-failure` findings until triaged. Do not silently convert them into confirmed app bugs.
- A confirmed finding without reproducible evidence must be downgraded to potential.
- Attach screenshots, traces, HTTP status, console/network evidence where available. Do not attach secrets.
- Redact passwords, tokens, cookies, session values, auth headers and URL secrets before writing reports.

## 8. Reporting rules

- Write `report.md`, `bugs.json`, `test-results.json`, `coverage.json`, `discovery.json`, `production-probe.json`, screenshots and traces under `qa/reports/<run>/` and mirror the latest run to `qa/reports/latest/`.
- Include environment, Git state, commands run, target URL, limits, summary counts, confirmed/potential/test-failure sections, blocked/skipped/not-tested areas, production status and agent handoff.
- State the verdict as scoped: passing checks do not prove absence of bugs.
- Never include `.env`, credentials, cookies, auth headers or local secret contents.
- Reports are generated output. Do not hand-edit latest reports to hide failures.

## 9. Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Executed checks passed; potential warnings or non-critical defects may remain. |
| 1 | At least one test failed or a confirmed P0/P1 bug exists. |
| 2 | Preflight/target unavailable, production probe blocked, or fatal harness error. |

A blocked production probe is not a product bug by itself, but it prevents release confidence.

## 10. Permission gates

Ask the user before:

- deleting or overwriting existing files;
- changing production data, running migrations or changing auth/permissions;
- using real accounts, credentials or production admin sessions;
- sending data to an external service;
- committing, pushing, creating a PR, deploying or changing hosting/DNS/domains;
- attempting tunnel or hosting recovery.

When in doubt, stop, record a blocker, and ask.
