# Crowdin local AI agent integration

Date: 2026-12-09

Repository: `hericotta/Sisyphus-Deck`

Worktree: `feat/crowdin-agent-workflow`

Pull request: `#27` (draft, open, not merged)

Crowdin project: `950551` (`sca-tid-zeroera`, “Thủy Triều Đỏ: ZeroERA”)

## Final answer

**THE LOCAL AGENT DOES NOT RECEIVE A CROWDIN TOKEN. IT USES A PROTECTED GITHUB
ACTIONS WORKFLOW THAT USES THE EXISTING REPOSITORY SECRET.**

The requested credential reuse is implemented as a GitHub Actions bridge:

```text
Termux local agent
  -> gh workflow run / GitHub API
  -> GitHub Actions job on refs/heads/main
  -> Crowdin API
  -> safe JSON result in the Actions log
```

The Crowdin token stays in GitHub Actions as `secrets.CROWDIN_PERSONAL_TOKEN`.
It is not written to a local file, repository file, command-line argument,
artifact, step summary, or workflow log. The local agent only has a GitHub CLI
session, which it uses to request the workflow and read its result.

### Status of the four requested conclusions

| Conclusion | Status |
| --- | --- |
| Local agent can read Crowdin | **YES, through GitHub Actions.** No direct Crowdin token is given to the agent. A fresh read-only workflow run on `main` succeeded. |
| Local agent can request the workflow to edit Crowdin | **YES, after the protected workflow is merged.** The request is a `workflow_dispatch`; write runs need environment review. |
| Local agent can upload a translation | **Implemented in the workflow; not yet executed against Crowdin.** `UPLOAD PASS` is not claimed. |
| Content can be verified after upload | **Implemented as a read-back in the same job; not yet executed against Crowdin.** |

The missing item is an **approved test project/resource**. Project `950551` was not
used for a write test. Production writes are disabled by a repository variable.
No translation was uploaded, edited, approved, deleted, or otherwise changed.

The protected workflow is prepared on branch `feat/crowdin-agent-workflow` and
is open as **PR #27 (draft)**. It is not merged into `main` yet, so the local agent
cannot dispatch it until review/merge is done.

## 1. Repository secret check

Checked with the authenticated GitHub CLI:

```text
$ gh secret list -R hericotta/Sisyphus-Deck
CROWDIN_PERSONAL_TOKEN    2026-12-07T15:35:42Z
```

This confirms only that the repository secret **exists** and when it was updated.
GitHub does not expose secret values to repository users, APIs, or this agent. I did
not read, print, export, or copy the value.

The existing `.github/workflows/crowdin-sync.yml` references it only through
`${{ secrets.CROWDIN_PERSONAL_TOKEN }}`. A fresh read-only `workflow_dispatch`
dry-run was executed on `main`:

| Run | Event | Ref | Result | Relevant steps |
| --- | --- | --- | --- | --- |
| `48275027480` | `workflow_dispatch` | `main` | **success** | `Validate Crowdin project and token`: success; `Crowdin dry-run`: success; upload/download sync steps: skipped |

That run proves the existing repository secret is usable by the existing workflow
for read-only project validation and Crowdin dry-run. It does not prove translation
write scope, because no write was attempted.

The run is read-only by construction: `mode=dry-run`, `upload_translations: false`,
`download_translations: false`, and `dryrun_action: true`.

## 2. Why there is no local Crowdin token

The previous local-token plan is superseded by this request. The credential state is:

| Item | State |
| --- | --- |
| Local Crowdin PAT in `~/.config/zeroera-crowdin/agent.env` | **Not created and not requested** |
| Local credential directory | `~/.config/zeroera-crowdin/`, mode `700` |
| Local `agent.env` | Mode `600`, token intentionally empty; unused by this integration |
| Crowdin token in repository | **No** |
| Crowdin token in `crowdin.yml` | **No**; only environment variable names |
| Crowdin token in local logs/files | **No** |
| Crowdin token in GitHub Actions artifacts | **No artifacts are created** |
| Crowdin token returned to the local agent | **No** |

The local `crowdin` CLI 5.6.1 installation on Termux remains available for manual
debugging, but it is not used by the protected upload/edit path because its local
token is empty. The workflow uses a Node REST client with the repository secret.

## 3. Protected workflow

New file: `.github/workflows/crowdin-agent.yml`.

Properties:

- `workflow_dispatch` only; no `pull_request`, no `pull_request_target`, no
  `push`, and no repository-dispatch trigger.
- The `read` job can run `read` and `verify` operations.
- The `write` job can run `upload` and `edit` operations.
- Both jobs require `github.ref == 'refs/heads/main'`.
- Both jobs check out `ref: main` with `persist-credentials: false`, so code run by
  the job is the trusted main-branch code.
- Both jobs use `permissions: contents: read` and no write permission to the
  repository.
- The read job uses the `crowdin-read` environment.
- The write job uses the `crowdin-write` environment with required reviewer
  `hericotta` and a custom deployment branch policy limited to `main`.
- The write job has a non-cancelling concurrency group, so two write requests do
  not overlap.
- The write job requires `confirm: I_UNDERSTAND` and a second environment-level
  reviewer approval.
- The Crowdin token is injected only as a step environment variable from
  `secrets.CROWDIN_PERSONAL_TOKEN`. It is never interpolated into a shell command,
  URL, file, artifact, summary, or JavaScript output.
- No `set -x`, `env` dump, `curl -v`, or token echo exists in the workflow.
- The workflow prints one safe JSON line with the prefix
  `CROWDIN_AGENT_RESULT=`. The local agent reads that line with
  `gh run view <run-id> --log`.

The existing `.github/workflows/crowdin-sync.yml` sync job was also given the
`crowdin-sync` environment. That environment is restricted to `main`, has no
reviewer (scheduled sync must remain automatic), and has
`can_admins_bypass: false`. This prevents a manual dispatch of that secret-using
job on an arbitrary branch. The new workflow is not merged yet; the environment
change takes effect only after the workflow change is merged.

## 4. Workflow operations and Crowdin API calls

The implementation is `scripts/crowdin/agent-request.mjs`.

| Operation | Crowdin API | Repository write | Approval | Project settings | Source write |
| --- | --- | --- | --- | --- | --- |
| `read` | `GET` project, languages, language progress, optional source string and translations | No | No | No | No |
| `verify` | `GET` translation/translations and source string | No | No | No | No |
| `upload` | `POST /projects/{projectId}/translations` | No | No | No | No |
| `edit` | `PATCH /projects/{projectId}/translations` with `op: replace`, `path: /<translationId>` | No | No | No | No |

Upload body:

```json
{
  "stringId": 123,
  "languageId": "vi",
  "text": "…",
  "pluralCategoryName": "other",
  "addToTm": false
}
```

`pluralCategoryName` is omitted for non-plural strings. `addToTm: false` avoids
adding test or draft content to the project translation memory.

The script never calls:

- `POST /projects/{projectId}/approvals`
- `PATCH /projects/{projectId}` or target-language changes
- source-string create/update/delete
- translation delete
- file imports, builds, downloads, or exports
- project member, task, report, webhook, glossary-write, or billing endpoints

The edit endpoint is a batch JSON Patch operation. It is not `PUT
/translations/{translationId}`, which is a restore operation and is not used.

### Read-back verification

Every successful `upload` or `edit` performs an immediate read-back:

1. Upload returns a translation id, or the script locates the new translation by
   `languageId` and `stringId`.
2. The script calls `GET /projects/{projectId}/translations/{translationId}`.
3. It compares exact text, string id, and language id.
4. It emits `verified: true` only when all comparisons pass.

A separate `verify` operation can read the translation again later, without a
write, using the same repository secret. The read job uses the `crowdin-read`
environment, so verification does not require a write reviewer.

### Translation validation before a write

The write path validates before calling `POST` or `PATCH`:

- the project has the target language enabled;
- the source string exists;
- the target text is non-empty and at most 20,000 characters;
- the source string's plural category exists when the source is plural;
- placeholders/interpolation variables are set-equal;
- unexpected HTML tags are rejected;
- missing HTML tags are rejected;
- `<script>`/`javascript:` and credential-like values are rejected;
- a severe length truncation is reported as a warning;
- NUL characters and empty translations are rejected.

The existing repository file-level validator
`scripts/crowdin/validate-translations.mjs` remains responsible for whole-file
checks such as missing/duplicate keys, array identity, and source/target file
comparison. Number/unit/symbol semantics and game-context suitability still
require human review; the workflow does not auto-approve a translation.

## 5. Production and test-project write gates

The workflow is fail-closed for writes:

```text
write request
  -> confirm must equal I_UNDERSTAND
  -> if project is 950551:
       CROWDIN_PRODUCTION_WRITES_ENABLED must be true
     else:
       project must be listed in CROWDIN_WRITE_TEST_PROJECT_IDS
  -> environment crowdin-write reviewer approval
  -> API write
  -> read-back
```

Current repository settings:

| Variable | Current value | Meaning |
| --- | --- | --- |
| `CROWDIN_PRODUCTION_WRITES_ENABLED` | `false` | Production project `950551` writes are blocked |
| `CROWDIN_WRITE_TEST_PROJECT_IDS` | Not configured | No test project is allow-listed, so all non-production writes are blocked |

Therefore **no write can be performed by the prepared workflow right now**, even
if it were merged and dispatched. This is intentional until an approved test
resource exists.

## 6. Actual Crowdin project and target languages

Read-only discovery, previously completed through the owner-scoped Crowdin MCP
connector, found:

| Field | Value |
| --- | --- |
| Numeric project ID | `950551` |
| Slug | `sca-tid-zeroera` |
| Name | `Thủy Triều Đỏ: ZeroERA` |
| Type | `file-based` |
| Source language | `zh-CN` |
| Enabled target languages | **11** |
| Visibility | `open` |
| Export approved only | `false` |
| Skip untranslated strings | `false` |
| Default glossary | `749823`, currently 0 terms |

The 11 actual target languages, with locale mappings, are:

| Crowdin ID | English name | Native name | Locale | Translation | Approval |
| --- | --- | --- | --- | ---: | ---: |
| `fr` | French | français | `fr-FR` | 0% | 0% |
| `de` | German | Deutsch | `de-DE` | 0% | 0% |
| `it` | Italian | italiano | `it-IT` | 0% | 0% |
| `ja` | Japanese | 日本語 | `ja-JP` | 0% | 0% |
| `ko` | Korean | 한국어 | `ko-KR` | 0% | 0% |
| `pt-PT` | Portuguese (Portugal) | português europeu | `pt-PT` | 0% | 0% |
| `ru` | Russian | русский | `ru-RU` | 0% | 0% |
| `en` | English | English | `en-US` | 59% | 59% |
| `vi` | Vietnamese | Tiếng Việt | `vi-VN` | 14% | 14% |
| `id` | Indonesian | Indonesia | `id-ID` | 0% | 0% |
| `th` | Thai | ไทย | `th-TH` | 0% | 0% |

The new workflow does not hardcode `en`/`vi`. It reads
`project.targetLanguageIds` from the Crowdin API for every run. A target language
that is disabled in Crowdin is simply not returned and is not processed. Existing
translations are not deleted when a language is disabled.

### Repository coverage caveat

The live project has **157 files**: 6 active/imported and 151 `not_imported`.
The local `data/crowdin/file-map.json` and `crowdin.yml` map only the six active
files. The new workflow can read and write individual strings in any enabled target
language through the API, but a complete download/validation pipeline for the 151
unimported files does not exist yet.

The committed `data/localization/languages.json` registry is still the older
`en`/`vi` registry. The workflow itself is dynamic, but refreshing the committed
registry requires a sync run that writes repository files. That is outside the
read/write translation workflow and was not run here.

The UI message catalogs are also currently limited to `vi`, `en`, and `zh`; new
locales have game-data translations but fall back to English UI messages.

## 7. API permissions

The workflow uses the existing token; token scopes are not exposed by GitHub. The
operations it needs are:

| Scope | Access | Used for |
| --- | --- | --- |
| `project.settings` | Read | Project metadata and enabled target languages |
| `project.status.progress` | Read | Language translation/approval progress |
| `project.source.string` | Read | Source string text, context, plural forms |
| `project.translation` | Read and Write | Read, upload, edit, and read back translations |
| `glossary` | Read (optional) | Glossary lookup, if used by the drafting workflow |
| `style-guide` | Read (optional) | Style-guide lookup |
| `tm` | Read (optional) | Translation-memory lookup |

Not used: project settings write, language management, source write, translation
delete, approvals, members, tasks, reports, webhooks, billing.

Crowdin does not provide a separate “edit but never approve” token scope.
`project.translation` write may also permit approval. This integration therefore
has two approval controls:

1. **Code control:** the workflow has no approval endpoint and no auto-approve
   option.
2. **Human control:** no approval is performed; any future approval requires a
   separate explicit policy and a separate workflow change.

For a hard technical boundary, use a dedicated Crowdin member with the Translator
role rather than a Manager/Proofreader owner token. That was **not** done here
because the user explicitly requested reuse of the existing repository secret and
no new token.

## 8. Workflow protection and residual risk

Added `.github/CODEOWNERS`:

```text
/.github/workflows/ @hericotta
/.github/CODEOWNERS @hericotta
```

Existing repository ruleset `Protect main - Production` is active and requires:

- a pull request before merging to `main`;
- Node checks and Rust checks;
- no deletion and no non-fast-forward updates.

Current repository collaborator state: only `hericotta` has admin/write access.
Fork pull requests do not receive repository secrets.

**Limitation:** the ruleset currently has `require_code_owner_review: false`.
The repository has only one maintainer. Enabling mandatory code-owner review would
make workflow PRs unmergeable because GitHub does not count a PR author's own
approval. CODEOWNERS is therefore declarative protection today; the hard runtime
control is the main-only environment plus required reviewer on the write job.
Add a second trusted maintainer and enable “Require review from Code Owners” when
that is possible.

**Residual GitHub limitation:** repository secrets are not scoped to one workflow
file. A workflow on a same-repository branch pushed by a user with write access
could request the repository secret. With only `hericotta` as a collaborator, that
requires compromise of the owner account. The dedicated workflow and existing
sync job are restricted to `main` by environments, and main is PR-only, but
absolute per-workflow secret isolation would require moving the existing token to
an environment secret or a dedicated bot account. That would require re-entering
the existing token in GitHub settings; the agent did not read or move the value.

## 9. Verification matrix

| Capability | Status | Evidence |
| --- | --- | --- |
| Repository secret exists | **PASS** | `gh secret list` returned the name, not the value |
| Existing workflow can use the secret | **PASS** | Run `48275027480`: token validation and Crowdin dry-run succeeded on `main` |
| Read project metadata/languages/progress | **PASS via existing workflow read-only run** | Same run; new read script also has a mocked API test |
| Read source string/translations | **PASS via read-only MCP discovery; new script mocked test** | 11 languages and sample strings read earlier; no new real read test |
| Dynamic all-language support | **PASS in code and tests** | Project `targetLanguageIds`; test uses 3 targets, not hardcoded `en`/`vi` |
| Upload translation | **IMPLEMENTED; NOT VERIFIED against Crowdin** | Unit/integration mock test passed; no real write |
| Edit translation | **IMPLEMENTED; NOT VERIFIED against Crowdin** | Mock `PATCH` and read-back test passed; no real write |
| Verify after upload | **IMPLEMENTED; NOT VERIFIED against Crowdin** | Mock upload/read-back and verify tests passed |
| Approval | **NOT PERFORMED** | No approval endpoint in code; policy forbids |
| Project settings/language changes | **NOT PERFORMED** | No settings PATCH; no language endpoint |
| Source changes/deletes | **NOT PERFORMED** | No source write endpoint |
| Translation delete | **NOT PERFORMED** | No delete endpoint |
| `READ PASS` for the new workflow | **NOT YET** | New workflow is not merged/run; existing workflow read-only run passed |
| `UPLOAD PASS` | **NOT CLAIMED** | No real upload |
| `EDIT PASS` | **NOT CLAIMED** | No real edit |
| `WRITE PASS` | **NOT CLAIMED** | No approved test resource |

A successful `--version`, a read-only API call, a mock-server test, or a probe that
does not persist data is not a write verification.

## 10. Approved test-resource plan and blocker

`WRITE PASS` requires an approved test resource. `950551` is production and was
not used.

Required steps:

1. Choose or create a Crowdin test project/resource. It must not be `950551`.
2. Ensure the existing repository token can read and write translations there.
3. Add the test project id to the repository variable
   `CROWDIN_WRITE_TEST_PROJECT_IDS` (comma-separated list).
4. Merge the protected workflow into `main`.
5. Run `upload` against one test string in one test language.
6. Read the translation back with `verify`; compare exact text, string id, and
   language id.
7. Run `edit` against the new translation; read back again.
8. Confirm the translation remained unapproved and no settings/source/language
   changed.
9. Only after those steps pass, decide whether to set
   `CROWDIN_PRODUCTION_WRITES_ENABLED=true`.

Current blocker: **no approved test project/resource id was provided**, and the
test allowlist is empty. Therefore the workflow correctly refuses all writes.

## 11. How the local agent requests an operation

The local agent uses its existing GitHub CLI session. It does not receive the
Crowdin token.

Read project languages and progress:

```bash
gh workflow run crowdin-agent.yml --ref main \
  -f operation=read \
  -f project_id=950551
```

Read one string and its translations in all enabled target languages:

```bash
gh workflow run crowdin-agent.yml --ref main \
  -f operation=read \
  -f project_id=950551 \
  -f string_id=123
```

Verify a known translation:

```bash
gh workflow run crowdin-agent.yml --ref main \
  -f operation=verify \
  -f project_id=950551 \
  -f translation_id=456
```

Read the safe result:

```bash
gh run list --workflow=crowdin-agent.yml --limit 1 \
  --json databaseId,status,conclusion,event,headBranch,createdAt
gh run view <run-id> --log | grep '^CROWDIN_AGENT_RESULT='
```

Upload to an allow-listed test project (after merge and test approval):

```bash
gh workflow run crowdin-agent.yml --ref main \
  -f operation=upload \
  -f project_id=<test-project-id> \
  -f language_id=vi \
  -f string_id=<test-string-id> \
  -f text='Xin chào {name}' \
  -f confirm=I_UNDERSTAND
```

The write job waits at the `crowdin-write` environment approval gate. The reviewer
approves in the GitHub UI. The job then writes, reads back, and prints a result
with `"verified": true`.

For multi-line translation text, use a JSON body with `gh api` instead of shell
quoting, for example:

```bash
jq -n \
  --arg text "$TRANSLATION_TEXT" \
  '{ref:"main",inputs:{operation:"upload",project_id:"<test>",language_id:"vi",string_id:"<id>",text:$text,confirm:"I_UNDERSTAND"}}' \
| gh api -X POST repos/hericotta/Sisyphus-Deck/actions/workflows/crowdin-agent.yml/dispatches --input -
```

## 12. Evidence and local checks

```text
Repository secret name check
  CROWDIN_PERSONAL_TOKEN, updated 2026-12-07T15:35:42Z
  Value not read or printed.

Existing read-only workflow
  Run 48275027480, event workflow_dispatch, headBranch main
  conclusion success
  Validate Crowdin project and token: success
  Crowdin dry-run: success
  Crowdin sync / upload / download: skipped

Environment setup
  crowdin-read:  main-only, no reviewer, can_admins_bypass=false
  crowdin-sync:  main-only, no reviewer, can_admins_bypass=false
  crowdin-write: main-only, required reviewer hericotta,
                 can_admins_bypass=false

Repository variable
  CROWDIN_PRODUCTION_WRITES_ENABLED=false

Pull request
  #27 (draft, open, not merged)
  Node checks: success
  Rust checks: success
  Local staging QA: success
  Crowdin sync validate-pr: success

Protected workflow code
  .github/workflows/crowdin-agent.yml
  scripts/crowdin/agent-request.mjs

Targeted tests
  node --test tests/crowdin-agent-workflow.test.mjs
  7 passed, 0 failed
  Includes read, upload/read-back, edit/read-back, verify, production gate,
  test-project gate, placeholder mismatch.
  No test calls the approval endpoint.

No Crowdin write was performed.
No approval was performed.
No source string, project setting, language, or existing translation was changed.
```

The full repository test suite was also attempted locally; unrelated pre-existing
tests require generated `data/normalized` files and the `fflate` dependency, which
are absent in this worktree. The new Crowdin workflow tests pass independently.

## 13. Acceptance answers

1. **Can the local agent read the Crowdin project?**
   **Yes, through GitHub Actions, without a direct Crowdin token.** The existing
   read-only workflow run on `main` succeeded and the new workflow has read/verify
   operations. It reads project metadata, all enabled target languages, progress,
   source strings by id, and translations. It does not perform a bulk download of
   all 157 files in one request.

2. **Can it work with all target languages, not only EN/VI?**
   **Yes for the workflow.** It reads `project.targetLanguageIds` dynamically. The
   live project has 11 targets: `fr`, `de`, `it`, `ja`, `ko`, `pt-PT`, `ru`, `en`,
   `vi`, `id`, `th`. Disabled languages are not processed. The committed website
   registry and UI catalogs are still stale/limited, which is a separate delivery
   issue.

3. **Can it edit translations?**
   **The workflow implements the supported API edit and read-back, but it has not
   been verified against Crowdin.** `EDIT PASS` is not claimed. The edit path is
   `PATCH /projects/{projectId}/translations` with a JSON Patch replace operation.

4. **Can it upload translations?**
   **The workflow implements upload and read-back, but no real upload has been
   performed.** `UPLOAD PASS` is not claimed. The test-project allowlist is empty
   and production writes are disabled.

5. **Can content be verified after upload?**
   **The workflow implements exact read-back verification; it has only been tested
   against a mock API so far.** A real test-project upload is still required before
   claiming verification against Crowdin.

6. **Can a new locale be handled without code changes?**
   **Yes for Crowdin discovery, reading, and translation operations.** The workflow
   derives the target list from the project. The website UI shell still needs a
   message catalog for full UI localization; otherwise it falls back to English.

## 14. Blockers and next actions

| Blocker | Impact | Resolution |
| --- | --- | --- |
| Protected workflow not merged | Local agent cannot dispatch it on `main` | Review and merge PR #27; environment protections are already configured |
| No approved test project/resource | `UPLOAD PASS`, `EDIT PASS`, `WRITE PASS` impossible | Provide an approved test project id; add it to `CROWDIN_WRITE_TEST_PROJECT_IDS` |
| Production writes disabled | No production upload/edit | Keep false until a real test passes; then explicitly enable |
| Existing token write scope unknown | Write test may fail with 403 | Test against the approved test project; do not probe production |
| No second maintainer | CODEOWNERS review cannot be mandatory | Add a trusted second maintainer, then enable code-owner review |
| Repository secret is repo-scoped | Not isolated to one workflow | Optional stronger isolation: move the existing token to an environment secret or dedicated bot; requires re-entering the value in GitHub settings |
| 151 files not imported; 6 mapped | Full local file coverage incomplete | Separate source/file-map/import decision |
| Registry only en/vi; UI catalogs only vi/en/zh | New locales not fully delivered | Separate sync/UI localization work |
| No automatic approval policy | Unapproved translations only | Keep manual review; do not add approval without explicit policy |

## 15. Final operational status

| Area | Status |
| --- | --- |
| Existing repository Crowdin secret confirmed | **PASS (name/metadata only; value never read)** |
| Existing workflow can use the secret | **PASS (fresh read-only dry-run on main)** |
| Local agent receives Crowdin token | **NO; by design** |
| Protected read workflow | **Prepared in branch/PR; environment configured** |
| Protected write workflow | **Prepared in branch/PR; environment configured** |
| All 11 target languages supported dynamically | **PASS in code and tests** |
| Real upload to Crowdin | **NOT PERFORMED** |
| Real edit to Crowdin | **NOT PERFORMED** |
| Real post-upload verification | **NOT PERFORMED** |
| Translation approval | **NOT PERFORMED; no approval endpoint** |
| Project settings/languages changed | **NO** |
| Source strings changed | **NO** |
| Translation deleted | **NO** |
| Crowdin token written to repository/local file/log/artifact | **NO** |
| `WRITE PASS` | **NOT CLAIMED** |
