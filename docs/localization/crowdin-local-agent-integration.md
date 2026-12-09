# Crowdin local AI agent integration

Date: 2026-12-09

Repository: `hericotta/Sisyphus-Deck`

Worktree: `docs/crowdin-local-agent-integration`

Crowdin project: `950551` (`sca-tid-zeroera`, “Thủy Triều Đỏ: ZeroERA”)

## Final answer

**SETUP COMPLETE UP TO AUTHENTICATION. LOCAL WRITE ACCESS IS NOT VERIFIED.**

What is ready:

- Crowdin CLI **5.6.1** runs on this Termux device through a Debian proot wrapper.
- A dedicated credential directory exists outside the repository:
  `~/.config/zeroera-crowdin/` with mode `700`; `agent.env` has mode `600`.
- The token file is intentionally empty. No local token has been created or used.
- The actual Crowdin project has **11 enabled target languages**, not only `en` and `vi`.
- Read-only discovery was completed through the existing Crowdin MCP connector:
  project metadata, language list, progress, 157-file inventory, a sample of source
  strings and a sample of English/Vietnamese translations.
- The repository’s dynamic-language code was exercised with a read-only fixture:
  it discovered all 11 targets without a code change.

What is not ready:

- No `READ PASS`, `UPLOAD PASS`, `EDIT PASS` or `WRITE PASS` is claimed for the
  local agent. The local PAT is missing.
- No translation was uploaded, edited, approved, deleted, or otherwise changed.
- No source string, project language, project setting, workflow, or existing
  approval was changed.
- The existing GitHub Actions Crowdin token was not read, exported, or reused.
- No temporary workflow was created to obtain a repository secret.

**The only remaining authentication action is for the user to create a dedicated
token and place it in `~/.config/zeroera-crowdin/agent.env` locally. The token must
not be sent through chat.**

## 1. Skills and references read

All eight requested skills and their reference files were read before setup:

| Skill | References read |
| --- | --- |
| `crowdin-api-client` | `SKILL.md`, `references/recipes.md` |
| `crowdin-cli` | `SKILL.md`, `references/commands.md`, `references/configuration.md`, `references/context.md`, `references/migrating-from-v4.md` |
| `translate` | `SKILL.md`, `references/formats.md`, `references/large-runs.md`, `references/resources.md` |
| `context-extraction` | `SKILL.md` |
| `glossary-terms-extraction` | `SKILL.md`, `references/cli.md`, `references/connector.md` |
| `glossary-term-translations` | `SKILL.md` |
| `lqa-evaluation` | `SKILL.md`, `references/cli.md`, `references/connector.md` |
| `integration-sync` | `SKILL.md`, `references/cli.md`, `references/connector.md` |

## 2. Crowdin CLI installation on Termux

### Native npm path

`npm install -g @crowdin/cli` installed **5.6.1**, but the launcher failed:

```text
Crowdin CLI could not find its binary for android-arm64
(expected in the @crowdin/cli-android-arm64 package)
```

There is no `@crowdin/cli-android-arm64` package. The Linux arm64 package is built
against glibc, while Termux uses Android bionic, so it cannot run natively.

### Working path

Crowdin CLI is installed inside a Debian proot container:

```text
Host command:   /data/data/com.termux/files/usr/bin/crowdin
Guest command:  /usr/local/bin/crowdin
Guest wrapper:  /usr/local/bin/crowdin-agent
Container:      proot-distro Debian
Version:        5.6.1
```

The host wrapper preserves the current working directory, so `crowdin.yml` in the
repository is found normally. It sources the token file inside the guest through
the default Termux/proot bind mount. The token is never placed in command-line
arguments.

Verified:

```text
$ crowdin --version
5.6.1

$ crowdin status
Crowdin agent: CROWDIN_PERSONAL_TOKEN is empty.
Create a token and put it in /data/data/com.termux/files/home/.config/zeroera-crowdin/agent.env (chmod 600); do not paste it into chat.
exit=78
```

The native npm package was removed after the failed attempt so there is no broken
`crowdin` shim.

## 3. Local authentication design

### Credential storage

```text
~/.config/zeroera-crowdin/                  mode 700
~/.config/zeroera-crowdin/agent.env         mode 600, empty token
~/.config/zeroera-crowdin/README.md         local instructions, no secret
```

The credential file is outside the repository. The repository `.gitignore` now
also excludes `.crowdin/`, the scratch area used by the translation/context
skills. `.env` and `.env.*` were already ignored.

`agent.env` contains only names and the project ID:

```dotenv
CROWDIN_PERSONAL_TOKEN=
CROWDIN_PROJECT_ID=950551
CROWDIN_BASE_URL=https://api.crowdin.com
```

`crowdin.yml` references `CROWDIN_PROJECT_ID` and `CROWDIN_PERSONAL_TOKEN`; it
contains no literal token.

### Token creation

Create the token in Crowdin:

<https://crowdin.com/settings#api-key>

Suggested name: `ZeroERA local agent (Termux)`.

The database/source repo has an existing GitHub Actions token with the same secret
name. **That token is not the local token and must not be reused.** The local token
must be created separately for this agent.

## 4. Recommended token scopes

Minimum for the requested read/upload/edit workflow:

| Scope | Access | Purpose |
| --- | --- | --- |
| `project.settings` | Read | Project metadata and target language IDs |
| `project.status` | Read | Translation and approval progress |
| `project.source` | Read | Source files and source strings |
| `project.translation` | Read and Write | Read translations, upload translations, edit translations |
| `glossary` | Read | Read the project glossary, if the scope is available |
| `style-guide` | Read | Read assigned style guides |
| `tm` | Read | Read assigned translation memories |

Do **not** select:

| Scope | Reason |
| --- | --- |
| `project.settings` Write | Would allow project settings and target-language changes |
| `language` | Organization language management |
| `project.source` Write | Would allow source edits/deletes |
| `project.member` | Member management |
| `project.task` | Task management, not required |
| `project.report` | Reports, not required |
| `project.webhook` | Webhooks, not required |
| `billing` | Not required |
| `*` | Never |

### Approval limitation

Crowdin does not expose a separate “edit but never approve” token scope.
`project.translation` Write covers adding and managing translations and may also
allow approvals. The “never approve” rule therefore has two layers:

1. **Agent policy:** no approval endpoint, no `--auto-approve-imported`, no
   `auto-translate --auto-approve-option`.
2. **Role boundary (recommended):** use a dedicated Crowdin project member with
   the **Translator** role, not Proofreader or Manager, and issue the token for
   that member. Then approval is blocked by the project role, not only by prompt
   instructions.

The current local token plan does not grant project settings, language management,
source writes, member management, or approval policy changes.

### Optional scopes not granted

These are not needed for translation editing, and are **not** included:

- `application.proxy` — required only for `crowdin app api` calls, including the
  `lqa-next` LQA app. Local LQA is therefore not verified.
- `project.source` Write — required to upload AI context (`crowdin context upload`)
  or to modify source strings. Context enrichment is local-only unless this is
  explicitly approved.
- `glossary` Write — required to add glossary terms/translations. The project
  glossary is currently read-only for this plan.
- `project.task` Write, `project.report` Write, `project.webhook`, `billing`.

## 5. Actual project discovery

Read-only discovery used the existing OpenCode Crowdin MCP connector. That
connector is authenticated as the project owner account and was used only for
GET/read operations. It is **not** the local agent credential and is not counted
as a local-agent READ verification. No MCP write tool was called.

### Project metadata

| Field | Value |
| --- | --- |
| Numeric project ID | `950551` |
| Slug | `sca-tid-zeroera` |
| Name | `Thủy Triều Đỏ: ZeroERA` |
| Type | `file-based` |
| Source language | `zh-CN` |
| Target languages | 11 enabled IDs (below) |
| Visibility | `open` |
| Language access policy | `open` |
| Export approved only | `false` |
| Skip untranslated strings | `false` |
| Default glossary | `749823` |

`zh-CN` is the source language and is excluded from the target list. The discovery
code uses `project.targetLanguageIds`, so a disabled language is not processed;
existing translation files are not deleted when a language is disabled.

### Target languages

All target languages returned by the project endpoint at discovery time:

| Crowdin ID | English name | Native name | Locale | Direction | Plurals | Translation | Approval | Local files |
| --- | --- | --- | --- | --- | --- | ---: | ---: | ---: |
| `fr` | French | français | `fr-FR` | ltr | one/other | 0% | 0% | 0/6 |
| `de` | German | Deutsch | `de-DE` | ltr | one/other | 0% | 0% | 0/6 |
| `it` | Italian | italiano | `it-IT` | ltr | one/other | 0% | 0% | 0/6 |
| `ja` | Japanese | 日本語 | `ja-JP` | ltr | other | 0% | 0% | 0/6 |
| `ko` | Korean | 한국어 | `ko-KR` | ltr | other | 0% | 0% | 0/6 |
| `pt-PT` | Portuguese (Portugal) | português europeu | `pt-PT` | ltr | one/other | 0% | 0% | 0/6 |
| `ru` | Russian | русский | `ru-RU` | ltr | one/few/many/other | 0% | 0% | 0/6 |
| `en` | English | English | `en-US` | ltr | one/other | 59% | 59% | 6/6 |
| `vi` | Vietnamese | Tiếng Việt | `vi-VN` | ltr | other | 14% | 14% | 6/6 |
| `id` | Indonesian | Indonesia | `id-ID` | ltr | other | 0% | 0% | 0/6 |
| `th` | Thai | ไทย | `th-TH` | ltr | other | 0% | 0% | 0/6 |

Notes:

- Every target language currently has the same six active Crowdin files and the
  same maximum word/phrase totals: **217,388 words** and **13,229 phrases**.
- English: 130,293 words / 12,916 phrases translated and approved.
- Vietnamese: 30,887 words / 1,370 phrases translated and approved.
- The other nine languages have zero translated and zero approved phrases.
- “Local files” is the number of downloaded local translation files, not the
  number of active Crowdin files.

### Active source files in Crowdin

The project’s active, imported source files are six. They account for the whole
217,388-word total:

| File ID | Crowdin path | Words | Phrases |
| ---: | --- | ---: | ---: |
| 1 | `/StringCn_zh-Hans.textmap.json` | 204,652 | 10,396 |
| 5 | `/ScarletTide-ZeroEra-GameTables/SdUnit.json` | 9,924 | 1,645 |
| 7 | `/ScarletTide-ZeroEra-GameTables/SubCard.json` | 695 | 649 |
| 9 | `/ScarletTide-ZeroEra-GameTables/Buff.json` | 235 | 64 |
| 11 | `/ScarletTide-ZeroEra-GameTables/ShipCabinSpot.json` | 734 | 395 |
| 13 | `/ScarletTide-ZeroEra-GameTables/LetterTemplate.json` | 1,148 | 80 |
|  | **Total** | **217,388** | **13,229** |

### Project file inventory gap

The Crowdin project lists **157 source files**:

- **6 active** imported files (the six above).
- **151 `not_imported`** files, including files such as `ResDungeon.json`,
  `LifeSkill.json`, `HeroTalentLevel.json`, `Map.json`, `Goods.json`, and others.

The repository’s `data/crowdin/file-map.json` maps only the six active files.
`crowdin.yml` also defines only those six file groups.

This means:

- **API-level project inventory:** readable; all 157 entries were listed.
- **Local production scope:** only 6/157 files are mapped and downloaded.
- **Full source-string read:** not performed for all 157 files; a sample of file 1
  was read successfully.
- The 151 `not_imported` files are a separate project/import issue. The local
  translation agent does not have permission to fix source imports, and this
  report did not modify them.

### Glossary and style guides

- Default glossary: `749823` (`Thủy Triều Đỏ: ZeroERA's Glossary`), source
  language `zh-CN`.
- Glossary terms: **0** at discovery time.
- Project style guides: **0** assigned at discovery time.
- Translation memories: not verified locally because the local token is absent.

Consequence: there is currently no populated project glossary or style guide to
drive terminology validation. The agent can use a local glossary/draft for
terminology, but uploading glossary terms would require a separate write scope and
explicit approval. That is not enabled by this plan.

## 6. Dynamic language support in the repository

The current code is already designed for dynamic Crowdin languages. It does not
hardcode `en`/`vi`.

Relevant files:

- `crowdin.yml` — no `export_languages` limit; uses `%locale%` translation paths
  and `CROWDIN_PROJECT_ID` / `CROWDIN_PERSONAL_TOKEN`.
- `data/crowdin/file-map.json` — six mapped active files; source `zh-CN`.
- `scripts/crowdin/preflight.mjs` — validates config, registry, token, and optional
  API verification.
- `scripts/crowdin/sync-languages.mjs` — fetches project metadata, all supported
  languages, target IDs, progress, and writes the public registry.
- `scripts/localization/language-registry.mjs` — locale normalization, native
  names, language-family deduplication, file-path helpers; no target-language list.
- `src/lib/languages.ts` — reads `data/localization/languages.json` and builds the
  UI language options dynamically.
- `src/lib/i18n.ts` — UI message catalogs are currently `vi`, `en`, and `zh` only.

### Registry is stale

`data/localization/languages.json` currently contains only **en** and **vi**; its
last successful sync was 2026-12-09T05:20:51Z. That is stale relative to the actual
11 target languages.

The code path was tested without touching Crowdin or the repository registry:

```text
node scripts/crowdin/sync-languages.mjs \
  --fixture /data/data/com.termux/files/usr/tmp/opencode/crowdin-languages-fixture.json \
  --metadata /data/data/com.termux/files/usr/tmp/opencode/crowdin-languages-generated.json \
  --write
```

Fixture result:

```text
configuredTargetLanguages: 11
translationReadyLanguages: 2   # en, vi (downloads exist)
selectableTargetLanguages: 2   # en, vi
websiteLocales: 3              # zh source + en + vi
```

This proves the discovery code handles 11 targets without a code change. The
fixture was written outside the repository and is not committed. The real registry
must be refreshed with the local token:

```bash
cd /data/data/com.termux/files/usr/tmp/opencode/zeroera-crowdin-local-agent
node scripts/crowdin/sync-languages.mjs --write
```

### UI shell limitation

The Crowdin target list is dynamic, but the application’s UI message catalogs are
only `vi`, `en`, and `zh` (`UI_MESSAGE_LOCALES`). A new Crowdin locale can have its
game-data translations, but its UI shell currently falls back to the available UI
messages (English). Full UI localization for `fr`, `de`, `it`, `ja`, `ko`,
`pt-PT`, `ru`, `id`, and `th` is a separate product/content task and is not solved
by language discovery alone.

## 7. Permission and verification status

The existing MCP connector is a read-only discovery path in this task. The local
agent has no token, so the following matrix separates the two.

| Capability | Local agent PAT | Read-only MCP discovery | Evidence |
| --- | --- | --- | --- |
| Read project metadata | **BLOCKED** | **PASS** | project 950551, name, slug, source `zh-CN`, 11 targets |
| Read target languages | **BLOCKED** | **PASS** | 11 IDs returned |
| Read translation status/progress | **BLOCKED** | **PASS** | `get_project_progress` for 11 languages |
| Read source file inventory | **BLOCKED** | **PASS** | 157 files, 6 active + 151 not imported |
| Read source strings | **BLOCKED** | **PASS (sample)** | file 1, string IDs 1 and 3 |
| Read translations | **BLOCKED** | **PASS (sample)** | en and vi, two strings each |
| Read glossary/style guide | **BLOCKED** | **PASS** | glossary 749823, 0 terms; 0 style guides |
| Upload translations | **BLOCKED / NOT TESTED** | Not allowed | no upload call made |
| Edit translations | **BLOCKED / NOT TESTED** | Not allowed | CLI has no translation-edit command; API PATCH documented below |
| Verify after upload | **BLOCKED / NOT TESTED** | Not allowed | no write to verify |
| Approve translations | **NOT GRANTED** | Not allowed | no approval call; policy forbids |
| Manage languages/settings | **NOT GRANTED** | Not allowed | no PATCH project call |
| Delete source/translation | **NOT GRANTED** | Not allowed | no delete call |
| Build/download translations | **BLOCKED** | Not run | no local token |
| GitHub sync / deployment | **NOT RUN** | Not applicable | no repo translation changes |

**No `WRITE PASS` is claimed.** A successful `--version`, a read-only API call, or
a POST/PATCH probe that does not persist data is not write verification.

### Direct translation edit

The CLI command reference includes `crowdin string edit` for **source strings**,
not an individual translation edit command. Direct translation editing must use the
Crowdin API v2:

```http
PATCH /api/v2/projects/{projectId}/translations
Content-Type: application/json

[
  { "op": "replace", "path": "/<translationId>", "value": { "text": "..." } }
]
```

The repository currently uses REST `fetch` rather than
`@crowdin/crowdin-api-client`. A small authenticated edit script would be required
before claiming direct-edit capability. None was created, because there is no local
token and no approved test resource.

## 8. Crowdin API surface for the planned workflow

Read-only:

```text
GET  /api/v2/projects/{projectId}
GET  /api/v2/projects/{projectId}/languages/progress
GET  /api/v2/projects/{projectId}/files
GET  /api/v2/projects/{projectId}/strings?fileId={fileId}
GET  /api/v2/projects/{projectId}/translations?languageId={languageId}
```

Translation write:

```text
POST  /api/v2/projects/{projectId}/translations
      body: { stringId, languageId, text }

PATCH /api/v2/projects/{projectId}/translations
      JSON Patch: [{ op: "replace", path: "/<translationId>", value: { text } }]
```

Important: `PUT /api/v2/projects/{projectId}/translations/{translationId}` is a
restore operation, not a text edit.

File translation import and build:

```text
POST /api/v2/projects/{projectId}/translations/imports
GET  /api/v2/projects/{projectId}/translations/imports/{importId}
POST /api/v2/projects/{projectId}/translations/builds
GET  /api/v2/projects/{projectId}/translations/builds/{buildId}/download
```

Prohibited for this agent:

```text
POST  /api/v2/projects/{projectId}/approvals      # no approval
PATCH /api/v2/projects/{projectId}                # no settings/language changes
      with targetLanguageIds
DELETE /api/v2/projects/{projectId}/...           # no deletes
```

## 9. Workflow design

The workflow follows the read → context/glossary → draft → validate → upload →
verify → download → GitHub sync → deployment order.

1. **Preflight and discovery**
   - `node scripts/crowdin/preflight.mjs --require-token --verify-api`
   - `crowdin project list -o json`
   - `crowdin language list --verbose -o json`
   - `node scripts/crowdin/sync-languages.mjs --write` (registry refresh only)
   - Snapshot the current language list, progress, file inventory, and target
     strings before changing anything.

2. **Read source and resources**
   - Read source files/strings through the API or `crowdin string list`.
   - Read the assigned glossary, style guides, and TM language pair when available.
   - The current glossary has zero terms and there are no style guides; build a
     local terminology sheet in `.crowdin/` first.
   - Context/AI-context writes require a write scope beyond source read
     (normally `project.source` write); if not explicitly granted, keep context
     local and do not call `crowdin context upload`.

3. **Draft per language**
   - One language at a time; use the `translate` skill’s gap rule and format rules.
   - Preserve placeholders, interpolation variables, HTML/Markdown tags, numbers,
     units, symbols, plural categories, and game context.
   - Use `.crowdin/translate/` scratch files; `.crowdin/` is gitignored.
   - Do not translate the source into itself, do not modify source strings.

4. **Validate before upload**
   - Run the repository validator where applicable.
   - Add a hard pre-upload gate for placeholder mismatches. The current
     `validate-translations.mjs` records `PLACEHOLDER_MISMATCH` as a **warning**, so
     the agent must promote placeholder mismatches to a blocking condition for
     upload.
   - Check ICU/plural forms against `language list --verbose` plural categories.
   - Check missing/duplicate keys, HTML/Markdown tags, numbers/units/symbols,
     length for UI fields, and terminology consistency.
   - Do not upload if any blocking check fails.

5. **Upload**
   - Preferred: `crowdin upload translations <file> -l <languageId>` with no
     `--auto-approve-imported`.
   - Or API `POST /translations` for individual strings.
   - `crowdin.yml` uses `update_option: update_as_unapproved`, which supports the
     “unapproved until human review” policy.
   - Never use `--auto-approve-imported` or auto-translate approval options.

6. **Verify after upload**
   - Read the same string back with `GET /translations?languageId=...` or the
     equivalent CLI/API read.
   - Compare text, language ID, string ID, and approval state.
   - If the read-back does not match, treat the upload as failed and report it.
   - Only after a real persisting write and successful read-back may the result be
     called `WRITE PASS`.

7. **Download and repository sync**
   - The production workflow downloads approved translations only
     (`export_only_approved: true`) and skips untranslated strings.
   - The local agent should download to a scratch location or a dedicated branch,
     validate, and open a PR; it must not push directly to `main`.
   - GitHub synchronization remains the existing scheduled workflow’s job. No
     GitHub token is used by the local Crowdin agent.

8. **Deployment**
   - Existing deployment pipeline remains unchanged.
   - A local Crowdin edit does not deploy automatically; approval and the approved-
     only download/PR path remain in between.

9. **Integration skill applicability**
   - `integration-sync` applies to CMS/app connectors, not to this file-based
     project. No Crowdin app integration is configured for this workflow.
   - `lqa-evaluation` via the `lqa-next` app requires `application.proxy`; that
     scope is not in the minimal token. LQA is therefore not verified locally.

## 10. Write verification plan (not executed)

`WRITE PASS` is blocked until all of the following exist:

1. A local PAT in `~/.config/zeroera-crowdin/agent.env`.
2. A **test project or test resource explicitly approved by the user**. Project
   `950551` must not be used for the write test.
3. A baseline read of the test string/translation.
4. One real persisting write (upload or edit).
5. A read-back that shows the exact new value.
6. A second edit and read-back if edit capability is being claimed.
7. Evidence that approval status remained unapproved and no project language or
   source string changed.

Planned test sequence:

```text
read baseline (test resource)
  → POST/PATCH one translation
  → GET read-back
  → compare exact text and language
  → PATCH edit
  → GET read-back
  → confirm unapproved
  → record IDs/timestamps
```

No cleanup/delete will be performed without separate approval. A write that cannot
be read back is a failure, not a partial pass.

## 11. Blockers and decisions needed

| Blocker | Impact | Resolution |
| --- | --- | --- |
| No local PAT | All local read/write verification blocked | User creates dedicated token in `agent.env` |
| Registry only en/vi | UI language registry stale | Run `sync-languages.mjs --write` after token |
| 151 `not_imported` files; 6 mapped | Full local project coverage impossible today | Decide whether to import/expand file map; requires project/source work outside this agent’s write scope |
| Glossary has 0 terms; no style guides | Terminology validation has no project source | Build local glossary/draft; upload later only with separate approval/scope |
| `project.translation` write may permit approval | Policy-only approval guard | Use dedicated Translator-role member for technical boundary |
| No translation-edit CLI command | Direct edit needs API script | Add an authenticated REST edit script after test approval |
| LQA app needs `application.proxy` | LQA app not available with minimal token | Keep LQA local or approve the extra scope |
| Context/glossary writes need extra scopes | Context/glossary upload blocked | Keep local, or approve source/glossary write explicitly |
| UI messages only vi/en/zh | New locales have English UI shell | Add UI catalogs per locale if full UI localization is required |
| No approved test project/resource | `WRITE PASS` impossible to claim | User provides test target and confirmation |
| Production delivery may still be en/vi-focused | New locales may not reach public site | Product decision on enabling locales/UI/deployment |

## 12. Acceptance answers

1. **Can the local agent read the entire Crowdin project?**
   **Conditionally, at API level.** The project inventory of 157 files and the
   language/progress metadata are readable, and a source-string sample was read.
   A full local-agent read is **BLOCKED** because there is no local PAT. The local
   repository maps only 6/157 files, so “entire project” is not complete in the
   local sync pipeline.

2. **Can it work with all target languages, not only en/vi?**
   **Yes for discovery and code design; blocked for local execution.** The live
   project has 11 targets, and the fixture test discovered all 11 without a code
   change. The committed registry is stale at 2, and the local agent cannot refresh
   it until the token exists.

3. **Can it edit translations directly?**
   **Not yet verified.** The API supports `PATCH /translations`; the CLI does not
   provide an individual translation-edit command. No edit script was added and no
   test write was performed. This is **BLOCKED**, not `EDIT PASS`.

4. **Can it upload translations?**
   **Not yet verified.** The CLI/API path is documented and configured, but no
   upload occurred. This is **BLOCKED**, not `UPLOAD PASS`.

5. **Can it verify after upload?**
   **Not yet tested.** The read-back plan is defined, but there is no token and no
   approved test resource. No `WRITE PASS` is claimed.

6. **Can a new locale be handled without code changes?**
   **Yes for discovery/data.** `sync-languages.mjs` and `languageOptions()` use the
   project’s live target list; the 11-language fixture proves it. Caveats: the
   registry must be refreshed with the token, and the UI shell falls back to
   English for locales without UI message catalogs.

## 13. Evidence log (no secrets)

```text
CLI
  crowdin --version
  → 5.6.1

  crowdin status
  → exit 78: CROWDIN_PERSONAL_TOKEN is empty

Repository preflight
  node scripts/crowdin/preflight.mjs
  → projectId 950551, source zh-CN,
    registeredTargetLanguages [en, vi],
    mappedFiles 6, tokenPresent false, apiVerified false

  node scripts/crowdin/preflight.mjs --require-token --verify-api
  → exit 1: CROWDIN_PERSONAL_TOKEN is not available in this environment

Read-only project discovery (MCP)
  → project 950551 / sca-tid-zeroera / zh-CN
  → 11 target languages
  → 217,388 words / 13,229 phrases per target
  → 157 files: 6 active, 151 not_imported
  → source sample: file 1, string IDs 1 and 3
  → translation samples: en and vi
  → default glossary 749823, 0 terms; 0 style guides

Dynamic-language fixture
  → configuredTargetLanguages: 11
  → translationReadyLanguages: 2
  → selectableTargetLanguages: 2

Credential storage
  → directory mode 700
  → agent.env mode 600, empty token
  → no token in repository, crowdin.yml, logs, or command-line arguments
```

## 14. Final operational status

| Area | Status |
| --- | --- |
| Crowdin CLI 5.6.1 installed and executable | **PASS** |
| Termux-compatible wrapper | **PASS (proot Debian)** |
| Credential file outside repository | **PASS (mode 600)** |
| Local token provisioned | **BLOCKED** |
| Local authentication | **BLOCKED** |
| Read-only project discovery | **PASS via MCP only; not local PAT** |
| 11 target languages discovered | **PASS via MCP** |
| Dynamic registry code handles 11 | **PASS (fixture)** |
| Committed registry refreshed to 11 | **BLOCKED (no token)** |
| Local READ verification | **BLOCKED** |
| Translation upload | **BLOCKED / NOT TESTED** |
| Translation edit | **BLOCKED / NOT TESTED** |
| Post-upload verification | **BLOCKED / NOT TESTED** |
| Approval | **NOT PERFORMED; policy forbids** |
| Project languages/settings changed | **NO** |
| Source strings changed | **NO** |
| GitHub Actions token reused | **NO** |
| Temporary secret-extraction workflow | **NO** |
| `WRITE PASS` | **NOT CLAIMED** |
