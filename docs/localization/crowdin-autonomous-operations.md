# ZeroERA — Autonomous Crowdin Operations

**Status:** implementation repaired and mock-tested; not yet exercised against the live Crowdin API. See `crowdin-operational-status.md` for the authoritative evidence table.

## What this system is

A protected GitHub Actions entry point plus a Node orchestrator that performs Crowdin translation operations for project `950551` (sca-tid-zeroera):

- `.github/workflows/crowdin-autonomous.yml` — `workflow_dispatch`-only workflow, restricted to `refs/heads/main`.
- `scripts/crowdin/autonomous-pipeline.mjs` — orchestrator implementing every operation.
- `scripts/crowdin/validate-translations.mjs` — shared placeholder, markup, secret and structure validation.
- `tests/crowdin-autonomous-pipeline.test.mjs` — mock-API coverage for all operations.

This workflow complements, and does not replace, `.github/workflows/crowdin-agent.yml` (single-step read/upload/edit/verify interface). Both share the `crowdin-agent-write` concurrency group so writes never overlap.

## Operations

| Operation | Writes | Required inputs | Behaviour |
|-----------|--------|-----------------|-----------|
| `read` | no | project; optional string/language | Discovers project, target languages, progress, source string, translations and approvals. |
| `upload` | yes | string_id, language_id, text | Refuses to write when an approved translation exists. Reuses an identical unapproved draft instead of duplicating it. Verifies the read-back. |
| `verify` | no | translation_id (or a preceding upload in the same run) | Re-reads the translation, checks text and associations, and runs LQA checks. |
| `edit` | yes | translation_id, text (or final_text) | Refuses to edit an approved translation. Verifies that the translation id and associations survive the edit. |
| `verify-after-edit` | no | translation_id, expected text | Proves text, id and association stability after an edit. |
| `lqa` | no | translation_id | Runs the shared blocking checks: empty text, NUL, secret-like values, unsafe HTML, unexpected and missing HTML tags, placeholder mismatch, structure. Fails the step on blocking findings. |
| `approve` | yes | translation_id | Re-runs LQA, refuses to overwrite another approved translation, calls `POST /projects/{projectId}/approvals`, then verifies both the translation and approval resources. |
| `final-read` | no | translation_id | Requires a matching approval record with `approvalStatus=approved`, matching ids and, when supplied, the expected text. |
| `full-pipeline` | yes | string_id, language_id, text; optional final_text | Runs read → upload → verify → edit → verify-after-edit → lqa → approve → final-read in one process and reports all eight stages. |

## Security gates

All gates fail closed before any write:

1. `CROWDIN_AGENT_CONFIRM=I_UNDERSTAND` — required for `upload`, `edit`, `approve` and `full-pipeline`. There is no default.
2. `CROWDIN_PRODUCTION_WRITES_ENABLED=true` — required when `project_id=950551`.
3. `CROWDIN_WRITE_TEST_PROJECT_IDS` — required for non-production projects; the project must be explicitly listed.
4. LQA blocking checks — run before approval; any blocking issue aborts approval.
5. Approved-translation protection — an existing approved translation is never edited, replaced or deleted. Approval of a second translation for the same string/language is refused.
6. Token handling — `CROWDIN_PERSONAL_TOKEN` is read only from the environment injected by GitHub Actions secrets; it is never printed or written to summaries.
7. Concurrency — the workflow uses `crowdin-agent-write` with `cancel-in-progress: false`, shared with `crowdin-agent.yml`.

## Invocation

Workflow: `https://github.com/hericotta/Sisyphus-Deck/actions/workflows/crowdin-autonomous.yml` (available after this workflow is merged to `main`).

Read-only discovery:

```text
operation: read
project_id: 950551
string_id: <real Crowdin string id>
language_id: vi
```

Single-run pilot (only after the owner explicitly authorizes production writes):

```text
operation: full-pipeline
project_id: 950551
language_id: vi
string_id: <untranslated string id discovered by read>
text: <draft translation>
final_text: <final translation, may equal text>
confirm: I_UNDERSTAND
```

Do **not** use string `101` as a pilot target: it already has an approved human Vietnamese translation (translation id 105). Use `read` to find a string with no translation in the target language.

## Local verification

```bash
node --check scripts/crowdin/autonomous-pipeline.mjs
node --test tests/crowdin-autonomous-pipeline.test.mjs
node --test tests/crowdin-agent-workflow.test.mjs
node --test tests/crowdin-validation.test.mjs tests/crowdin-translations.test.mjs tests/crowdin-prune.test.mjs
```

Mock tests prove code behaviour only. They do not prove Crowdin permissions, project configuration or production readiness.

## Known limitations

- The orchestrator generates no translations. `text` (and optionally `final_text`) must come from an authorized translation source. Machine translation is outside this workflow.
- Sequential operations share in-memory state only inside one process. A standalone `edit`/`approve`/`final-read` must be given `translation_id`; it resolves string/language from the API.
- `full-pipeline` edits the draft to `final_text`. When `final_text` is omitted, the edit writes the same text and still verifies id stability; this is deliberate for environments without a second draft.
- Approval verification assumes the Crowdin approvals list reflects the new approval immediately. Any eventual-consistency failure aborts the run rather than claiming success.
- Workflow environment reviewers are not used. Autonomous execution relies on the repository variable gate plus the explicit confirm input, as designed. Repositories that require reviewer approval for every write should use `crowdin-agent.yml` instead.
