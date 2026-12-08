# Coding Agent Workflow — QA Handoff

This is the mandatory workflow for a coding agent picking up work from the Sisyphus-Deck QA harness. Read [QA_RULES.md](QA_RULES.md) first.

## 1. Read the evidence before editing

1. Open `qa/reports/latest/report.md`.
2. Open `qa/reports/latest/bugs.json` and `qa/reports/latest/test-results.json`.
3. Read `qa/reports/latest/coverage.json` for scope and blocked areas.
4. If present, read `qa/reports/latest/production-probe.json`.
5. Do not treat a passing suite as proof of no bugs. Do not ignore blocked/not-tested areas.

## 2. Verify the worktree and environment

```bash
cd ~/ScarletTide-Wiki
git remote -v
git branch --show-current
git status --short --branch
```

- Preserve all existing modified and untracked files. Do not reset, clean, checkout, restore or stash.
- Confirm the local staging server is serving the **current repository**, not a stale worktree or tunnel. Set `QA_BASE_URL` explicitly.
- Never read or print `.env`, `.runtime/admin-password.txt`, tokens, cookies or auth headers.
- Do not commit, push, deploy, run migrations or change auth/hosting without explicit user approval.

## 3. Pick one actionable item

Use this order:

1. Confirmed P0/P1 bugs.
2. Test failures requiring triage (P0/P1 first).
3. Confirmed P2/P3 defects.
4. Potential findings after human triage.

For each item record:

- bug ID and fingerprint;
- severity and category;
- affected route/viewport/locale;
- evidence links;
- reproduction command;
- expected vs actual.

## 4. Reproduce before fixing

```bash
cd ~/ScarletTide-Wiki/qa
QA_BASE_URL=http://127.0.0.1:3010 node run-qa.mjs --ids=<BUG-RELATED-ID>
```

- Targeted `--ids` runs skip discovery and production by default.
- Reproduce in the same viewport and locale.
- Open the screenshot/trace from the report.
- Inspect the DOM/network/console evidence directly.

## 5. Triage the failure honestly

Classify the item as one of:

- **Product bug** — reproducible application defect; fix source and add/adjust regression coverage.
- **Test defect** — stale selector, wrong expectation, missing visibility/ancestor handling, fixture drift; fix the test without weakening the product requirement.
- **Environment blocker** — stale server, missing data, browser/CDP failure, production tunnel down; record blocked; do not modify the app to hide it.
- **Not tested** — safety contract or missing capability; keep it explicit.

A test failure is not permission to change the assertion until the expected product behavior is confirmed.

## 6. Implement a minimal fix

- Keep changes consistent with the existing structure, naming and style.
- Do not modify root `package.json` scripts or unrelated source.
- Do not read or write production data, credentials, auth configuration or hosting state.
- Do not disable tests, add broad `waitForTimeout` sleeps, or catch-and-ignore failures to make a suite green.
- If a test is wrong, fix the test and explain why the product behavior is correct.
- If the product is wrong, fix the product and keep the test as the regression.

### UI/accessibility findings

- Prefer semantic HTML and accessible names over test-only attributes.
- For discovery false positives (hidden `<details>`, ancestor elements), fix the discovery visibility/obscuring logic, not the app.
- Re-run discovery after UI changes.

## 7. Regression

Run in this order:

```bash
# 1. The exact failing test
QA_BASE_URL=http://127.0.0.1:3010 node run-qa.mjs --ids=<ID>

# 2. The affected suite
QA_BASE_URL=http://127.0.0.1:3010 node run-qa.mjs --suite=<suite>

# 3. The full local suite without external production noise
QA_BASE_URL=http://127.0.0.1:3010 node run-qa.mjs --suite=all --no-production

# 4. Discovery if layout/a11y/navigation changed
QA_BASE_URL=http://127.0.0.1:3010 node run-qa.mjs --suite=discovery --max-pages=34

# 5. Read-only production probe only when the target is healthy and permitted
node run-qa.mjs --suite=production --target=production
```

Attach the new run ID, report path and evidence to the handoff.

## 8. Handoff response format

Report back with:

1. **Bug/task:** ID, fingerprint, severity, status.
2. **Triage decision:** product bug / test defect / blocker, with evidence.
3. **Root cause:** concise, file/selector/behavior.
4. **Changes:** files changed, test changes, why.
5. **Regression:** commands run, run IDs, pass/fail/blocked counts.
6. **Remaining risks:** blocked/not-tested areas, production status.
7. **Approval needed:** commit/push/deploy/hosting/data/auth actions, if any.

Do not say “all tests pass” without stating scope and blocked areas.

## 9. Definition of done

- The issue is reproduced and triaged.
- A minimal fix is implemented or a blocker is recorded.
- The failing test passes or is explicitly reclassified with justification.
- Affected suite and full local regression pass.
- Discovery is clean for changed UI routes (or remaining findings are potential/confirmed and documented).
- Evidence is attached; no secrets are present.
- Reports are regenerated; source worktree remains preserved.
- No commit, push, deploy, migration or production change was performed without approval.

## 10. Stop conditions

Stop and ask the user when:

- a fix requires production data, real accounts, auth/permission changes or a migration;
- the only way to make a test pass is to weaken a security assertion;
- the environment is stale or production is down and the cause is external;
- a destructive Git command or file deletion seems necessary;
- a commit, push, PR, deploy or hosting/DNS change is requested.
