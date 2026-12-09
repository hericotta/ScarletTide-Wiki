# Crowdin → GitHub synchronization audit

Date: 2026-12-09
Repository: `hericotta/Sisyphus-Deck`
Workflow: `.github/workflows/crowdin-sync.yml`

## Final answer

**Does Crowdin → GitHub translation synchronization actually work every 30 minutes?**

**PASS (SCOPED).**

The Crowdin authentication, bilingual download, validation, automation-branch push and translation PR path have been proven. The 30-minute schedule is configured and the workflow is enabled. A scheduled execution *after* enabling real sync has not yet been observed, and automatic delivery to the public production website is **not** complete.

## Previous implementation architecture

```text
scheduled GitHub Actions (every 30 minutes)
  → Crowdin GitHub Action
  → download approved EN/VI translations
  → validate mapped JSON files
  → push automation/crowdin-sync
  → create/update PR into dev/zeroera-hosting
  → auto-merge after checks
```

The workflow also supports manual `dry-run` and `sync` modes and runs validation on translation PRs.

## Root causes found

1. **Scheduled sync was a no-op.**
   - `CROWDIN_SYNC_ENABLED` was not set.
   - Scheduled runs exited successfully at the gate without synchronizing.
2. **PR creation was disabled.**
   - GitHub Actions was not permitted to create pull requests.
   - The real sync reached the PR step and failed with:
     `GitHub Actions is not permitted to create or approve pull requests`.
3. **Stranded automation branch.**
   - If the automation branch already contained downloaded translations but the current run had no new working-tree changes, the workflow skipped PR creation.
4. **Production delivery gap.**
   - Translation PRs target `dev/zeroera-hosting`.
   - The public production site runs from `main`.
   - The Termux production server is not automatically rebuilt when a translation PR merges.

## Fixes applied

- Set repository variables:
  - `CROWDIN_PROJECT_ID=950551`
  - `CROWDIN_SYNC_ENABLED=true`
  - `CROWDIN_UPLOAD_SOURCES=true`
- Enabled GitHub Actions pull-request creation while keeping default workflow permissions read-only.
- Patched the workflow in PR #9 to detect existing automation-branch changes and still create/update the translation PR when no new download changes are present.
- Created and merged the stranded translation PR #8 into `dev/zeroera-hosting`.

## Schedule and timezone

```yaml
schedule:
  - cron: '*/30 * * * *'
```

GitHub Actions cron is UTC. This is every 30 minutes at minutes 00 and 30.

The workflow is active on the default branch. Two scheduled runs existed before repair and both were successful no-ops due to the disabled gate.

## Authentication verification

Verified without exposing the token:

```text
Crowdin project: sca-tid-zeroera
Numeric project ID: 950551
Source language: zh-CN
Target languages: en, vi
Mapped files: 6
Crowdin API verified: true
```

Secret name: `CROWDIN_PERSONAL_TOKEN`  
The value was never read or printed.

## Crowdin configuration

- Project slug: `sca-tid-zeroera`
- Project ID: `950551`
- Source: `zh-CN`
- Targets: `en`, `vi`
- Branch configuration: no Crowdin branch name is set in the workflow.
- Approval export: `export_only_approved: true`
- Untranslated strings: skipped.

## Language and file mapping

```text
/StringCn_zh-Hans.textmap.json
/ScarletTide-ZeroEra-GameTables/SdUnit.json
/ScarletTide-ZeroEra-GameTables/SubCard.json
/ScarletTide-ZeroEra-GameTables/Buff.json
/ScarletTide-ZeroEra-GameTables/ShipCabinSpot.json
/ScarletTide-ZeroEra-GameTables/LetterTemplate.json
```

## Actual GitHub Actions evidence

| Run | Event | Result |
| --- | --- | --- |
| `48209272918` | Manual dry-run | **PASS** |
| `48210469808` | Manual real sync | **FAIL** at PR creation permission |
| `48212832635` | Manual real sync after permission fix | **PASS** |
| PR #8 | Automation branch → `dev/zeroera-hosting` | **MERGED** |

The automation branch contained real downloads for both locales, including:

```text
data/crowdin/en/...
data/crowdin/vi/...
data/crowdin/sync-status.json
```

## Controlled synchronization result

- Crowdin dry-run listed exactly the six mapped source files.
- Real sync pushed `automation/crowdin-sync` at `329f9f8`.
- Translation files were downloaded for both English and Vietnamese.
- Validation passed.
- PR #8 was created and merged into `dev/zeroera-hosting`.

## Production translation verification

**BLOCKED / NOT COMPLETE.**

- The synchronization PR targets `dev/zeroera-hosting`, not `main`.
- The public website production build is served from `main`.
- No automatic Termux rebuild/deploy is connected to merged translation commits.
- The public website has therefore not been verified to display the newly merged Crowdin translations.

## Remaining blockers

1. No post-enable scheduled run has yet been observed completing a real synchronization.
2. Translation PRs do not target the production branch `main`.
3. The Termux production server does not automatically rebuild after `main` changes.
4. Non-required Cloudflare/Netlify preview checks continue to fail; they are outside the `main` Ruleset requirements.

## Final operational status

| Area | Status |
| --- | --- |
| 30-minute schedule configured | **PASS** |
| Workflow enabled | **PASS** |
| Crowdin authentication | **PASS** |
| EN/VI download | **PASS** |
| File mapping | **PASS** |
| Validation | **PASS** |
| Automation branch delivery | **PASS** |
| Translation PR creation and merge | **PASS** |
| Post-enable scheduled execution | **NOT TESTED** |
| Production website translation delivery | **BLOCKED** |

---

## Localization v2 update (2026-12-09)

This section supersedes the status rows above where they differ; the earlier text is kept as
history.

| Area | v2 status |
| --- | --- |
| Language list source | Crowdin API `targetLanguageIds`, written to `data/localization/languages.json` |
| Hardcoded language arrays | Removed from `crowdin.yml`, file map, preflight, validator, workflow status and PR body |
| Project languages observed | 11 targets (`fr, de, it, ja, ko, pt-PT, ru, en, vi, id, th`) + source `zh-CN` |
| Languages with real translations | 2 (`en` 59%, `vi` 14%); the other 9 are 0% |
| Readiness rule | A language is ready only when exported files contain actually translated strings |
| Empty exports | Pruned only for not-ready languages with 0 usable strings (54 files); en/vi never touched |
| Translation PR target | `main` |
| Translation PRs merged | #18 `192028d`, #24 `1938dea` |
| Termux watcher | Running, PID `26076`, 300 s interval |
| Automatic deployment | Verified: `e3a6d5d`, `71a2224`, and `1938dea` each detected, built, health-checked and deployed |
| Production public EN/VI DOM | **PASS** when the tunnel is reachable (`Ridon` vs `Rydon`, `html lang` en/vi) |
| Public tunnel | Intermittent 502/timeouts from zrok/OpenZiti edge-router network; retries return 200 |
| Post-enable scheduled execution | **STILL NOT OBSERVED** (GitHub scheduler has not fired the cron since 04:29Z) |
| Live language removal/duplicate test | **NOT TESTED** (would require changing the real Crowdin project) |

Evidence report: `docs/localization/production-translation-delivery-report.md`.

