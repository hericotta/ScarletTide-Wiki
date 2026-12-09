# ZeroERA — Autonomous Crowdin Operations

**Status:** implementation merged to `main`, mock-tested (18/18), and verified read-only against the real Crowdin API (run `48411091519`). Write paths remain **NOT TESTED** against the live service.

**Workflow:** `.github/workflows/crowdin-autonomous.yml` (GitHub workflow id `447548762`, state `active`)
**Orchestrator:** `scripts/crowdin/autonomous-pipeline.mjs`
**Shared validation:** `scripts/crowdin/validate-translations.mjs`
**Tests:** `tests/crowdin-autonomous-pipeline.test.mjs`

This workflow complements `.github/workflows/crowdin-agent.yml` (single-step interface). Both share the `crowdin-agent-write` concurrency group so translation writes never overlap.

## Operations

| Operation | Writes | Required inputs | Behaviour |
|-----------|--------|-----------------|-----------|
| `read` | no | project; optional string/language | Discovers project, all target languages, progress, the source string, translations and approvals. |
| `upload` | yes | string_id, language_id, text | Refuses to write when an approval resource already exists. Reuses an identical unapproved draft instead of duplicating it. Verifies the read-back. |
| `verify` | no | translation_id (or a preceding upload in the same run) | Re-reads the translation, checks text and associations, and runs LQA checks. |
| `edit` | yes | translation_id, text (or final_text) | Refuses to edit an approved translation. Verifies that the translation id and associations survive the edit. |
| `verify-after-edit` | no | translation_id, expected text | Proves text, id and association stability after an edit. |
| `lqa` | no | translation_id | Runs the shared blocking checks: empty text, NUL, secret-like values, unsafe HTML, unexpected/missing HTML tags, placeholder mismatch and structure. Fails the step on blocking findings. |
| `approve` | yes | translation_id | Re-runs LQA, refuses to overwrite another approved translation, calls `POST /projects/{projectId}/approvals`, then verifies the approval resource and the unchanged translation text. |
| `final-read` | no | translation_id | Requires a matching approval resource, matching ids and, when supplied, the expected text. |
| `full-pipeline` | yes | string_id, language_id, text; optional final_text | Runs read → upload → verify → edit → verify-after-edit → lqa → approve → final-read in one process and reports all eight stages. |

## Approval semantics (verified against the live API)

- In Crowdin API v2, an approval is represented by the **existence of an approval resource**. The approval payloads returned for project `950551` do not include an `approvalStatus` field; approval `1125` for translation `105` was returned as `{id, translationId, stringId, languageId, createdAt, user}` with no status.
- The pipeline therefore treats a matching active approval record as `approved`, and only explicit `disapproved`/`rejected` statuses (if a future API version returns them) as inactive.
- `GET /projects/{id}/translations/{translationId}` on the live project omitted `stringId`, `languageId` and `approvalStatus`. The pipeline resolves associations from the payload when present, otherwise from the `string_id`/`language_id` inputs, otherwise from the approval record.
- **Standalone `edit`, `verify-after-edit`, `lqa`, `approve` and `final-read` calls should supply `string_id` and `language_id` together with `translation_id`.** The full pipeline supplies them by construction.
- Approval verification reads the approval resource again after `POST`; it does not rely on a status field on the translation object.

## Security gates

All gates fail closed before any write:

1. `CROWDIN_AGENT_CONFIRM=I_UNDERSTAND` — required for `upload`, `edit`, `approve` and `full-pipeline`. There is no default.
2. `CROWDIN_PRODUCTION_WRITES_ENABLED=true` — required when `project_id=950551`. The workflow preflight checks the repository variable before the script runs.
3. `CROWDIN_WRITE_TEST_PROJECT_IDS` — required for non-production projects; the project must be explicitly listed.
4. Blocking LQA checks — run before approval; any blocking issue aborts approval.
5. Approved-translation protection — an existing approval blocks upload; an approved translation cannot be edited; approving a second translation for the same string/language is refused.
6. Token handling — `CROWDIN_PERSONAL_TOKEN` is injected from GitHub Actions secrets and never printed or written to summaries.
7. Concurrency — `crowdin-agent-write` with `cancel-in-progress: false`, shared with `crowdin-agent.yml`.

## Invocation

Workflow: `https://github.com/hericotta/Sisyphus-Deck/actions/workflows/crowdin-autonomous.yml`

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

Do **not** use string `101` as a pilot target. It already has an approved human Vietnamese translation (translation id 105, approval id 1125).

## Real API verification (read-only)

Run `48411091519` on `main`, `workflow_dispatch`, conclusion **success**:

- Project `950551` (`sca-tid-zeroera`, "Thủy Triều Đỏ: ZeroERA"), source `zh-CN`, 11 target languages.
- String `101` (`ArmorStoreLevel5`) source `需首先拥有一个至少5级的装配店`.
- Vietnamese translation `105`: `Trước tiên, bạn cần phải sở hữu một Xưởng Lắp Ráp đạt ít nhất cấp 5`.
- Approval `1125` exists for translation `105`, string `101`, language `vi`, created 2026-12-07.

This proves the read path, authentication, project discovery, language discovery, string retrieval, translation listing and approval listing against the live service. It does not prove any write path.

## Local verification

```bash
node --check scripts/crowdin/autonomous-pipeline.mjs
node --test tests/crowdin-autonomous-pipeline.test.mjs          # 18/18
node --test tests/crowdin-agent-workflow.test.mjs               # 7/7
node --test tests/crowdin-validation.test.mjs \
           tests/crowdin-translations.test.mjs \
           tests/crowdin-prune.test.mjs                          # 12/12
```

All 37 Crowdin tests pass in the combined command. Mock tests prove code behaviour only.

## Known limitations

- The orchestrator generates no translations. `text` (and optionally `final_text`) must come from an authorized translation source.
- Sequential operations share in-memory state only inside one process. Standalone operations must supply `translation_id`; supplying `string_id` and `language_id` is strongly recommended because the live API omits them from translation payloads.
- `full-pipeline` edits the draft to `final_text`. When `final_text` is omitted, the edit writes the same text and still verifies id stability.
- Approval verification assumes the approvals list reflects the new approval immediately and fails closed otherwise.
- Workflow environment reviewers are not used. Autonomous execution relies on the repository variable gate plus the explicit confirm input, as designed. Repositories requiring reviewer approval for every write should use `crowdin-agent.yml` instead.
