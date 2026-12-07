# Crowdin auto-sync for Sisyphus-Deck

Date: 2026-12-07
Crowdin project slug: `sca-tid-zeroera`
Language direction: Simplified Chinese (`zh-CN`) → English (`en`) and Vietnamese (`vi`)

## Status

Implemented locally in the `dev/zeroera-hosting` worktree. **Not activated and
not verified by a live GitHub Actions run.** No Crowdin source upload or
translation download was performed because the Crowdin token exists only as a
GitHub Actions secret and cannot be read from Termux.

English and Vietnamese are both configured in `crowdin.yml`, but bilingual
support is **not claimed as verified** until the authenticated API check and
both export paths succeed in GitHub Actions.

## Phase 0 audit findings

| Item | Finding |
| --- | --- |
| Git root | Current Termux project checkout (use `git rev-parse --show-toplevel`) |
| Remote | `https://github.com/hericotta/Sisyphus-Deck.git` |
| Current branch in the main worktree | `main` (with a pre-existing unfinished rebase; not modified) |
| Development branch | `dev/zeroera-hosting`, checked out in a linked worktree |
| Default branch | `main` |
| Existing workflows | only `.github/workflows/jekyll-gh-pages.yml` on `origin/main`; none on `dev/zeroera-hosting` |
| Existing Crowdin config | none |
| Localization source | JSON TextMap, XLIFF, secondary JSON maps, legacy VI JSON |
| Source language | `zh-CN` (from the XLIFF metadata) |
| Target languages | `en` and `vi` (configured; exact API codes must be verified in Actions) |
| Normalization | build-time via `scripts/build-data.mjs` into `data/normalized/*.json` |
| Runtime loading | `src/lib/server/data.ts` reads normalized JSON; UI strings are in `src/lib/i18n.ts` |
| Validation | `npm run data:validate`, Rust localization audit, Node tests |
| Hosting | supervised SvelteKit on `127.0.0.1:3000` with zrok primary and Cloudflare fallback |
| Rust engine | local CLI only; no HTTP listener |

The existing `data/source/Thủy Triều Đỏ_ ZeroERA_vi.xliff` records
`source-language="zh-CN"`, `target-language="vi"`, and `project-id="950551"`.
That file is evidence for the Vietnamese path only. The Crowdin editor exposes
both `zhcn-en` and `zhcn-vi`. The public Crowdin project page for
`sca-tid-zeroera` also exposes `GLOBAL_CURRENT_PROJECT_ID = 950551`. The GitHub
workflow rechecks the numeric ID, project identifier, source language, and both
target language codes through the Crowdin API before any upload.

## Crowdin file mapping

The existing XLIFF export references these Crowdin project paths:

```text
/StringCn_zh-Hans.textmap.json
/ScarletTide-ZeroEra-GameTables/Buff.json
/ScarletTide-ZeroEra-GameTables/LetterTemplate.json
/ScarletTide-ZeroEra-GameTables/SdUnit.json
/ScarletTide-ZeroEra-GameTables/ShipCabinSpot.json
/ScarletTide-ZeroEra-GameTables/SubCard.json
```

`data/crowdin/file-map.json` maps them to the local source files and
`crowdin.yml` uses Crowdin's `dest` option to retain those server paths. This is
the evidenced subset, not proof of the complete Crowdin file tree. A dry-run
must be reviewed before the first upload.

Approved English and Vietnamese downloads are written under:

```text
data/crowdin/en/<Crowdin project path>
data/crowdin/vi/<Crowdin project path>
```

No translation is written into `data/source`.

## Workflow

File: `.github/workflows/crowdin-sync.yml`

- Schedule: `*/30 * * * *`
- Manual: `workflow_dispatch` with `dry-run` or `sync` mode.
- Concurrency group `crowdin-sync`, no overlap.
- `CROWDIN_PERSONAL_TOKEN` is passed only to the Crowdin action/preflight.
- Actions are pinned to full commit SHAs:
  - `actions/checkout` `v7.0.1`
  - `crowdin/github-action` `v3.6.1`
- Real sync is gated by repository variable `CROWDIN_SYNC_ENABLED=true`.
- Source upload is separately gated by `CROWDIN_UPLOAD_SOURCES=true`.
- Downloads use both configured locales (`en`, `vi`), `export_only_approved`,
  and `skip_untranslated_strings`.
- The workflow validates files before committing.
- A single `automation/crowdin-sync` branch and PR are reused.
- Auto-merge uses the built-in `GITHUB_TOKEN` with `--auto --squash`; no PAT is
  used for GitHub operations.
- The PR validation checkout sets `persist-credentials: false`.
- No commit or PR is created when there are no changes.

**Important:** GitHub only runs scheduled workflows from the default branch.
This workflow must be merged into `main` before the 30-minute schedule can run,
even though it creates PRs against `dev/zeroera-hosting`.

## Validation

`scripts/crowdin/validate-translations.mjs` checks each downloaded locale
independently against the mapped source:

- Per-locale summaries and a combined failure result.
- UTF-8 with fatal decoding and JSON syntax.
- Unknown keys and IDs not present in the source.
- Duplicate array IDs.
- Empty translations.
- Placeholder and interpolation token preservation.
- Unexpected HTML tags, `<script>`, and `javascript:` URLs.
- Credential-like output.
- Missing keys/records are counted as untranslated, not deleted.
- Source files are read-only and hashed in the report.

Run locally:

```sh
npm run crowdin:validate
npm run test:crowdin
```

The validator intentionally treats a partial approved translation as valid with
missing-key counts. It does not approve translations; Crowdin's approval policy
is the authority.

## Local Termux deployment agent

File: `scripts/localization-sync-agent.sh`

- Polls every 300 seconds by default.
- Fetches `origin/dev/zeroera-hosting`.
- Refuses to pull when the working tree is dirty.
- Requires a fast-forward relationship; never resets or force-checks out.
- In `--apply` mode: snapshots `data/normalized`, fast-forwards, validates
  Crowdin files, rebuilds and validates data, then restarts only the SvelteKit
  server.
- Restores the last-known-good normalized snapshot if validation, build, or
  restart fails.
- Records state in `.runtime/localization-agent/status.json`.
- Is a no-op in the current dirty main worktree; this is intentional.

Commands:

```sh
scripts/localization-sync-agent.sh status
scripts/localization-sync-agent.sh once
scripts/localization-sync-agent.sh start
scripts/localization-sync-agent.sh stop
scripts/localization-sync-agent.sh logs
```

The agent never receives the Crowdin token.

## Required GitHub configuration

Repository Settings → Secrets and variables → Actions:

| Name | Kind | Required value |
| --- | --- | --- |
| `CROWDIN_PERSONAL_TOKEN` | Secret | Already added by the user; never display it |
| `CROWDIN_PROJECT_ID` | Variable | Recommended: `950551` (workflow falls back to this verified value) |
| `CROWDIN_SYNC_ENABLED` | Variable | `true` only after the manual dry-run is reviewed |
| `CROWDIN_UPLOAD_SOURCES` | Variable | `true` only after the dry-run file list is approved |

Repository settings that need manual action:

1. Merge `.github/workflows/crowdin-sync.yml` into `main` so the schedule exists.
2. Allow GitHub Actions to create pull requests (Settings → Actions → General).
3. Give the workflow read/write permission where required by the repository's
   Actions policy.
4. Protect `dev/zeroera-hosting` and require the `validate-pr` check before
   merge, if auto-merge is expected to wait for CI.
5. Confirm that `CROWDIN_SYNC_ENABLED` is not `true` until the dry-run is reviewed.

## Testing performed

```text
node --test tests/crowdin-validation.test.mjs
  7 passed, 0 failed

node scripts/crowdin/preflight.mjs
  projectId=950551, source=zh-CN, targetLanguages=[en,vi], mappedFiles=6,
  tokenPresent=false, apiVerified=false

node scripts/crowdin/validate-translations.mjs
  locales=2, 12 files untranslated, 0 invalid, 0 errors
  en: 6 untranslated, 0 errors
  vi: 6 untranslated, 0 errors

workflow YAML parsed successfully with js-yaml
crowdin.yml parsed successfully with js-yaml
```

Not tested:

- Live Crowdin API authentication and project metadata.
- Crowdin dry-run file matching.
- Source upload or approved translation download.
- A real GitHub Actions run.
- Auto-merge and branch protection.
- The Termux agent applying a merged translation commit.

## Pause and recovery

- Pause cloud sync: set `CROWDIN_SYNC_ENABLED=false`.
- Pause source uploads: set `CROWDIN_UPLOAD_SOURCES=false`.
- Stop the local agent: `scripts/localization-sync-agent.sh stop`.
- Restore last-known-good normalized data: the agent keeps it under
  `.runtime/localization-agent/last-good/`; failures restore it automatically.
- Do not release or delete Crowdin reservations or files without explicit
  permission.

## Remaining blockers

1. This environment has no GitHub HTTPS credential, so the workflow commit
   cannot be pushed and no Actions run can be triggered from here.
2. The Crowdin token is a GitHub secret; it cannot be used locally for API
   verification.
3. The complete Crowdin file tree has not been confirmed.
4. The site data build is not fully reproducible in a fresh checkout because
   some required secondary data is untracked.
5. Auto-merge requires branch protection/required checks to be configured on
   the PR base branch.
