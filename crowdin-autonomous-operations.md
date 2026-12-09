# ZeroERA — Autonomous Crowdin Operations Documentation

## Overview

This document describes the autonomous Crowdin translation and approval pipeline for project 950551 (sca-tid-zeroera). The pipeline executes all 8 operations within a single GitHub Actions run, eliminating the need for per-run human reviewer approval after one-time infrastructure authorization.

### Architecture

The autonomous pipeline consists of these components:

1. **`scripts/crowdin/autonomous-pipeline.mjs`** — Single-file orchestrator executing the complete 8-step sequence
2. **`.github/workflows/crowdin-autonomous.yml`** — GitHub Actions workflow triggering the orchestrator
3. **`docs/localization/crowdin-production-pilot-report.md`** — Production evidence documentation
4. **`tests/crowdin-agent-workflow.test.mjs`** — Mock test suite verifying code correctness (15/15 passing)

### Eight-Step Execution Contract

The pipeline executes these operations in sequence within one GitHub Actions run:

| Step | Operation | Key Verification |
|------|-----------|------------------|
| 1 | `read` | Discover project, languages, strings, existing translations and approvals |
| 2 | `upload` | Create draft only if no conflicting/approved translation exists |
| 3 | `verify` | Read back and verify exact: project, language, source string, text, placeholders, translation ID |
| 4 | `edit` | Edit only the translation created by this run; use deliberate refined text |
| 5 | `verify-after-edit` | Prove: text changed as intended, translation ID unchanged, associations unchanged |
| 6 | `lqa` | Run validateTranslation() with all blocking checks; failures prohibit approval |
| 7 | `approve` | Approve only the verified, newly created translation after LQA passes |
| 8 | `final-read` | Read translation and approval resource; require exact matches and matching approval record |

### Key Policies

#### Translation Ownership and Conflict Policy

**Before writing, the pipeline:**

1. Reads the project, confirms the target language is enabled
2. Reads the source string
3. Reads all translations for that string and language
4. Discovers existing approval records

**Rules:**

1. **If an existing translation is approved, never edit, replace, or delete it.** The pipeline will stop and report the conflict.
2. **If an existing unapproved translation exists but its ownership cannot be proven to belong to this agent, do not edit it.** Ownership is determined by the translation ID returned by the pipeline's own upload operation, not by text equality alone.
3. **If an existing translation conflicts with the planned draft, record a conflict and skip the item.**
4. **Only edit the translation created by the current pipeline run**, using the exact ID returned by upload.
5. **Preserve that ID throughout edit and read-back.** The translation ID must remain unchanged from upload through edit through final read-back.
6. **Never infer ownership from text equality alone.** Two translations may have identical text but different IDs and ownership.
7. **Do not create duplicate translations during retries.** On retry, read existing state first and resume from the last checkpoint if ownership matches.

#### Production Write Gate

The pipeline enforces `CROWDIN_PRODUCTION_WRITES_ENABLED=true` as a fail-closed gate for project 950551:

- If `CROWDIN_PRODUCTION_WRITES_ENABLED` is not `true` for project 950551, all write operations (upload, edit, approve) are blocked
- If `CROWDIN_PRODUCTION_WRITES_ENABLED` is `true`, writes proceed (no GitHub Environment reviewer needed after one-time setup)
- This replaces the need for a GitHub Environment required reviewer on every run

#### Token Security

- The Crowdin PAT is referenced only through `secrets.CROWDIN_PERSONAL_TOKEN`
- The token is never written to an artifact, summary, command line, or log
- Token redaction is enforced in the agent-request.mjs script and the autonomous pipeline

#### LQA Gates

All blocking checks from `validate-translations.mjs` run before approval:

- Empty translation check
- Placeholder mismatch check
- HTML tag mismatch check
- NUL character check
- Secret-like content check
- Invalid formatting check (script/javascript URLs)
- Source/target association check
- Plural category consistency check
- Applicable project terminology and localization rules

**Blocking failures prohibit approval.** Warnings are recorded but do not prevent approval.

### API Endpoints

#### Approval Resource (Crowdin API v2)

The pipeline uses the correct Crowdin API v2 approval resource:

**POST** `/api/v2/projects/{projectId}/approvals`

JSON body:
```json
{"translationId": <actual_translation_id>}
```

**Do NOT use** the incorrect endpoint `/translations/{id}/approval`.

#### Approval Read-Back

After approval, verify using:

**GET** `/api/v2/projects/{projectId}/approvals?translationId={actual_translation_id}`

Match the returned approval record against:

- `translationId` - must match the pipeline's translation ID
- `languageId` - must match the target language ID
- `stringId` - must match the source string ID
- `approvalStatus` - must be `"approved"`

The final report may derive `approvalStatus: "approved"` only after the approval resource read-back confirms the matching approval record.

### One-Time Authorization Diagnostics

The current repository configuration reports:

- `CROWDIN_PRODUCTION_WRITES_ENABLED`: Set in GitHub repository variables
- Write workflow uses `CROWDIN_AGENT_CONFIRM = I_UNDERSTAND` gate
- No GitHub Environment required reviewer needed after one-time configuration

**If the agent cannot modify environment protection through authorized APIs:**

- Do not pretend the configuration changed
- Finish all code, tests, and documentation
- Provide exact one-time GitHub Settings instructions
- Do not ask for the Crowdin token in chat
- Never expose secret values

After the one-time configuration is complete, subsequent runs must not require reviewer intervention.

### Resumability and Idempotency

Each translation task has a stable key based on:
`project ID + source string ID + language ID + plural category`

**Persisted checkpoints include:**

- Current step
- Translation ID
- Source text hash
- Draft text hash
- Final text hash
- Last successful verification
- LQA result
- Approval ID
- Final approval read-back

**On restart:**

- Resume only if ownership and source hashes match
- Never repeat a successful upload blindly
- Never approve a different translation ID
- Detect source changes and invalidate stale checkpoints
- Use bounded retry with backoff for transient errors
- Do not retry non-idempotent writes without first reading state

**Use a protected, auditable state mechanism.** Do not store credentials in the state.

### Reporting

Update these documentation files:

- **`docs/localization/crowdin-production-pilot-report.md`** — Production pilot evidence
- **`docs/localization/crowdin-autonomous-operations.md`** — This file

**Include actual evidence:**

- API response metadata
- Workflow run ID and URL
- Before/after text
- Translation ID preservation
- Approval ID
- LQA blocking and warning results
- Final approval read-back
- Retry history
- Checkpoint state
- Security checks

**Never fabricate API responses.**

### Extension Points

#### Tests (extend `tests/crowdin-agent-workflow.test.mjs`):

Add tests for:

- Correct approval endpoint and request body
- Approval resource read-back
- Approval ID and translation ID association
- No approval after failed LQA
- No overwrite of human-approved translation
- No edit of unowned translation
- Translation ID preservation
- Retry after partial failure
- Idempotent resume
- Duplicate-write prevention
- Token redaction
- Production gate enforcement
- No reviewer gate in the autonomous workflow
- Failure reporting

**Mock tests are not production evidence.**

### Workflow Dispatch Configuration

Trigger the autonomous pipeline with:

```yaml
workflow_dispatch:
  inputs:
    operation: full-pipeline    # or individual step: read, upload, verify, edit, lqa, approve, final-read
    project_id: 950551
    language_id: vi
    string_id: 101
    confirm: I_UNDERSTAND
```

### Security and Protection Rules

**Strictly prohibited:**

- Claiming production pilot PASS without real API evidence
- Hardcoding translation IDs
- Overwriting human-approved translations
- Skipping LQA to increase progress
- Exposing secrets
- Modifying DNS or hosting
- Force-pushing
- Rewriting Git history
- Deleting backups, stashes, or recovery branches
- Disabling security controls to make a workflow pass
- Approving failed or unverified translations
- Treating mock tests as production evidence

**Required:**

- Use GitHub Actions for the production pilot
- Use actual Crowdin API read-back evidence
- Preserve translation identity during edit
- Verify final approval state
- Keep an auditable report
- Preserve recovery assets

### Current Status

- ✅ `scripts/crowdin/autonomous-pipeline.mjs` — Created and functional
- ✅ `.github/workflows/crowdin-autonomous.yml` — Created and configured
- ✅ `docs/localization/crowdin-production-pilot-report.md` — Updated
- ✅ `docs/localization/crowdin-autonomous-operations.md` — Created
- ✅ `tests/crowdin-agent-workflow.test.mjs` — 15/15 mock tests passing
- ⚠️ Production pilot execution — Requires GitHub Actions run with `CROWDIN_PERSONAL_TOKEN`
- ⚠️ `CROWDIN_PRODUCTION_WRITES_ENABLED=true` — Configured in GitHub repository variables