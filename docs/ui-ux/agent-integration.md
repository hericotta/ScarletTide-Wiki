# Coding-Agent Integration

Status: **PARTIAL** · Date: 2026-12-09.

## What exists

- `qa/AGENT_WORKFLOW.md` defines the reproduce → triage → fix → regression → handoff loop.
- `qa/src/lib/bugs.mjs` produces deterministic bug fingerprints, severity, status and an `agentTask` with verification command and candidate files.
- `qa/reports/latest/bugs.json` and `report.md` are the machine/human handoff.
- The QA workflow uploads `qa/reports/latest` as an artifact on every run.
- This cycle itself used the loop: six UI failures were reproduced, triaged as product defects, fixed, regression-tested and merged.

## What does not exist

- No coding agent is executed inside GitHub Actions.
- No LLM credentials, agent runtime or sandbox are configured in CI.
- No automatic commit/push from the QA workflow.
- The deployment target is the Termux supervisor; see [deployment-automation.md](deployment-automation.md).

## Safe integration options

| Option | Status | Notes |
| --- | --- | --- |
| Handoff artifact (`bugs.json` + `report.md`) | **AVAILABLE** | Existing output; consumed by a human or external agent |
| Generated `agent-handoff.md` | **AVAILABLE** | `qa/scripts/agent-handoff.mjs` derives a prioritized brief from `bugs.json`; uploaded with the QA artifact |
| CI-invoked coding agent | **BLOCKED** | Needs a sandbox, scoped token, review gate and cost approval |
| Auto-commit from agent | **NOT ALLOWED BY DEFAULT** | Must remain behind review and explicit deployment gates |
| Auto-deploy from agent | **BLOCKED** | See deployment automation investigation |

## Guardrails for any future agent

1. Read `qa/QA_RULES.md` and `qa/AGENT_WORKFLOW.md`.
2. Reproduce before editing; never weaken an assertion without confirming expected behavior.
3. Never read or print `.env`, tokens, cookies or admin credentials.
4. No production data mutation, admin CRUD, migrations or auth changes without approved staging.
5. Fix one coherent batch; run the affected suite, then the full local suite.
6. Commit only verified changes; production deployment remains a separate gated step.
7. Stop on destructive Git operations, secrets, hosting/DNS changes or unresolved infrastructure failures.

## Remaining work

- Decide who reviews agent-generated patches before commit.
- Provision a sandbox and scoped credentials only if CI-side agent execution is approved.
- Add the handoff step to the QA workflow artifact path if a future branch wants it generated automatically on failure.
