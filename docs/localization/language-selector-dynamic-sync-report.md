# Language selector & dynamic Crowdin localization sync

Date: 2026-12-09
Repository: `hericotta/Sisyphus-Deck` (ZeroERA Wiki / Scarlet Tide)
Crowdin project: `sca-tid-zeroera` (numeric id `950551`)
Production branch: `main`
Production runtime: Termux node server on `127.0.0.1:3001`, public tunnel `https://sisyphus.share.zrok.io`

## 1. Architecture before and after

### Before

- `src/lib/i18n.ts` declared `Locale = 'vi' | 'zh' | 'en'` and a hardcoded `locales` array.
- `Topbar.svelte` rendered one link per hardcoded locale (segmented control, not a dropdown).
- `hooks.server.ts` accepted a cookie only if it was one of the three hardcoded values.
- `crowdin.yml` restricted downloads with a hardcoded `export_languages: [en, vi]`.
- `data/crowdin/file-map.json` carried a hardcoded `targetLanguages: [en, vi]`.
- `scripts/crowdin/preflight.mjs` required those two languages in both the file map and `crowdin.yml`.
- The validator looked for translations at `data/crowdin/<two-letter code>/<crowdin server path>`, but the Crowdin CLI actually wrote `data/crowdin/<code>/<source path>`. All 12 downloaded files were therefore reported as "untranslated" even though they existed.
- `scripts/build-data.mjs` read only the legacy Vietnamese XLIFF and secondary files. The downloaded Crowdin JSON was never consumed by the website.
- The workflow wrote `targetLanguages: ['en', 'vi']` into `sync-status.json` and the PR body by hand.
- The production site runs from `main`; an earlier workflow revision targeted `dev/zeroera-hosting`. This was corrected in main before this work was rebased (PR #11).

### After

```text
Crowdin project (targetLanguageIds)
  → scripts/crowdin/sync-languages.mjs  (API metadata, names, locales, enabled state)
  → data/localization/languages.json   (single source of truth, no language array in code)
  → src/lib/languages.ts               (server-side locale decisions + public dropdown options)
  → LanguageSelector.svelte            (dropdown, native names, codes, selected state)
  → /api/locale/[locale]               (cookie switch, route + query preserved)

Crowdin approved translations
  → crowdin.yml (%locale%, no export_languages)
  → data/crowdin/<locale>/<source path>
  → scripts/crowdin/validate-translations.mjs
  → scripts/build-data.mjs             (TextMap keys + table fields + exact-text reuse)
  → data/normalized/*.json
  → SvelteKit UI
```

## 2. Crowdin language data source

`scripts/crowdin/sync-languages.mjs` reads the Crowdin API v2 server-side:

| Endpoint | Purpose |
| --- | --- |
| `GET /api/v2/projects/{projectId}` | Project identifier, source language, **enabled target language ids** |
| `GET /api/v2/languages` | Per-language `id`, `locale`, two/three-letter codes, English name |
| `GET /api/v2/projects/{projectId}/languages/progress` | Translation/approval progress (best effort) |

The token comes from `CROWDIN_PERSONAL_TOKEN` and is only passed to the workflow step. It is never written to metadata, logs, the client bundle, or the repository.

The API run in workflow [48235244493](https://github.com/hericotta/Sisyphus-Deck/actions/runs/48235244493) produced:

| Field | Value |
| --- | --- |
| Source language | `zh-CN` (`zh-CN`, website `zh`, html `zh-Hans`) |
| Target languages enabled | `en`, `vi` |
| Crowdin locales | `en-US`, `vi-VN` |
| Native names | English, Tiếng Việt |
| Source also listed as target? | No |
| Translation files present | 6/6 for each language |
| Translation progress (Crowdin) | en 59%, vi 14% |

A language that is merely *supported by Crowdin* is not shown. Only ids present in the project's `targetLanguageIds` are registered, and the source language is removed from the target list.

## 3. How the language count is computed

Everything is derived; no number is hardcoded.

- `configuredTargetLanguages` = unique enabled target ids after normalization and deduplication, excluding the source language family.
- `translationReadyLanguages` = configured languages with at least one valid mapped translation file on disk.
- `selectableTargetLanguages` = enabled **and** translation ready.
- `websiteLocales` = selectable target languages + the source language (original content).

The dropdown header displays `configured languages · ready languages`. A configured language without files is listed as disabled (`Chưa đồng bộ`), never as ready. For the verified project state the values are:

```text
configuredTargetLanguages: 2
translationReadyLanguages: 2
selectableTargetLanguages: 2
websiteLocales: 3 (2 translations + source)
```

## 4. Detecting new, disabled, or duplicate languages

- Every successful sync compares the Crowdin `targetLanguageIds` with `data/localization/languages.json`.
- A new id gets an entry: Crowdin id, locale, two/three-letter codes, native/English names from `Intl.DisplayNames`, website locale, translation directory candidates, file counts.
- A removed/disabled id disappears from the registry on the next successful sync. Its translation files are **archived, not deleted**; no Git history is rewritten.
- Locale spelling is canonicalized (`vi_vn` → `vi-VN`, `ZH-cn` → `zh-CN`). Duplicates collapse by `languageFamilyKey`:
  - Simplified vs Traditional Chinese stay distinct (`zh-Hans` vs `zh-Hant`).
  - Regional variants of English/Vietnamese collapse to the existing UI catalogue.
  - Other regional variants stay distinct (for example `pt-BR` vs `pt-PT`).
  - The merged ids are recorded under `mergedFrom`.
- If the Crowdin API is unavailable, `--keep-on-failure` keeps the last valid registry and writes nothing. The website never calls Crowdin at request time, so the selector keeps working.

## 5. Translation synchronization

- `crowdin.yml` no longer contains `export_languages`; the action exports every enabled project language. The path placeholder is `%locale%` (unique per Crowdin language) instead of `%two_letters_code%`.
- `file-map.json` records the local `translationPath` for each Crowdin file (the path the CLI actually writes).
- Approved translations only (`export_only_approved: true`), untranslated strings skipped.
- The workflow refreshes the registry after download, validates every mapped file, runs the Crowdin and language-registry tests, writes `sync-status.json` from the registry, and commits `data/crowdin` + `data/localization` only when something changed.
- Merge conflicts on the long-lived automation branch are resolved only for generated localization files by keeping the deployment branch version; Crowdin re-downloads them. Any other conflict fails the job and nothing is pushed.
- `scripts/build-data.mjs` now loads every language directory:
  - TextMap object keys are direct translations.
  - Game-table arrays are matched by identity field, or positionally when Crowdin drops numeric ids; string fields feed an exact-source-text index.
  - Ambiguous source texts are not guessed.
  - Empty or malformed files are skipped with a warning; valid files are never deleted.
  - The source language is never written into target maps.

## 6. Changed files

| Area | Files |
| --- | --- |
| Language registry | `data/localization/languages.json`, `data/localization/last-successful-sync.json`, `scripts/crowdin/sync-languages.mjs`, `scripts/crowdin/write-sync-status.mjs`, `scripts/localization/language-registry.mjs` |
| Crowdin config | `crowdin.yml`, `data/crowdin/file-map.json`, `data/crowdin/README.md`, `data/crowdin/sync-status.json` |
| Validation | `scripts/crowdin/preflight.mjs`, `scripts/crowdin/validate-translations.mjs` |
| Build/data | `scripts/build-data.mjs`, `scripts/localization/crowdin-translations.mjs`, `scripts/validate-data.mjs` |
| Website | `src/lib/i18n.ts`, `src/lib/languages.ts`, `src/lib/format.ts`, `src/lib/components/LanguageSelector.svelte`, `src/lib/components/Topbar.svelte`, `src/lib/components/LocalizedText.svelte`, `src/hooks.server.ts`, `src/routes/+layout.server.ts`, `src/routes/+layout.svelte`, `src/routes/api/locale/[locale]/+server.ts` |
| Automation | `.github/workflows/crowdin-sync.yml`, `.github/workflows/ci.yml`, `scripts/localization-sync-agent.sh` |
| Tests | `tests/language-registry.test.mjs`, `tests/crowdin-translations.test.mjs`, `tests/fixtures/crowdin-languages.bootstrap.json`, `tests/crowdin-validation.test.mjs`, `tests/translations.test.mjs`, `qa/src/functional/locale.mjs`, `qa/TEST_CASES.md` |

Crowdin also delivered 12 translation files under `data/crowdin/en-US/` and `data/crowdin/vi-VN/` (TextMap + 5 game tables per language). Legacy `en/` and `vi/` directories are retained.

## 7. Tests and results

| Test | Result |
| --- | --- |
| `npm run check` (svelte-check) | PASS, 0 errors / 0 warnings |
| `npm test` (node:test) | PASS, no failures (1 pre-existing skip) |
| `npm run data:build` on synced translations | PASS |
| `npm run data:validate` | PASS |
| `npm run build` | PASS |
| Crowdin file validation (real metadata) | 2 locales, 12 files, 12 valid, 0 errors, 10 warnings |
| QA i18n suite LOC-001..005 | 5/5 PASS |
| Full GitHub "Local staging QA" on the translation PR | PASS |
| Chromium WebDriver UI test | 15/15 checks PASS |
| GitHub CI Node checks / Rust checks | PASS on PR #15, #17, #18 |
| Crowdin workflow real sync | PASS, run 48235244493 |
| Production build + restart | PASS, deployed main `192028d` |

Warnings are non-fatal: placeholder mismatches in approved Crowdin strings and "array identity unavailable" for Crowdin array exports that drop numeric ids. They are recorded, not silently accepted as clean.

The 15 Chromium checks covered: trigger rendering, closed/open state, all configured languages plus source, native names, exactly one selected option, mobile (390 px) menu inside the viewport, scrollable menu, height limit, outside-click close, Escape close, English option link, route preservation on `/characters/3001`, cookie update, `html lang`, and English UI text. Screenshots were written to the runtime directory.

## 8. 30-minute workflow evidence

- Cron: `*/30 * * * *` in `.github/workflows/crowdin-sync.yml`.
- Workflow `Crowdin localization sync` is active on the default branch.
- Repository variables: `CROWDIN_SYNC_ENABLED=true`, `CROWDIN_UPLOAD_SOURCES=true`, `CROWDIN_PROJECT_ID=950551`.
- Scheduled runs existed before this change (`48144620205`, `48010070347`) but were successful no-ops while the gate was disabled.
- After the changes, the real sync was executed manually and succeeded ([48235244493](https://github.com/hericotta/Sisyphus-Deck/actions/runs/48235244493)), producing PR #18.
- A scheduled run *after* this change has not yet been observed. This is listed as NOT TESTED; the cron itself is unchanged and was already active.

## 9. Commit SHAs

| Purpose | SHA |
| --- | --- |
| Language selector, registry, validator, build integration | `27ce3b1` (PR #15 squash) |
| Automation-branch conflict handling | `53134ec` (PR #17 squash) |
| Real Crowdin language metadata + translations | `192028d` (PR #18 squash) |
| Production deployment | `192028d` |

The report itself is committed separately; it is documentation only.

## 10. Production check

Deployed with the repository's existing `scripts/production-auto-deploy.sh` mechanism (the production watcher was not running, so one deployment was executed explicitly). Verified against the node production server on `127.0.0.1:3001`:

| Check | Result |
| --- | --- |
| `GET /` | HTTP 200 |
| Dropdown data | English, Tiếng Việt, 中文（中国） |
| `html lang` with `locale=en` | `en` |
| `html lang` with `locale=zh` | `zh-Hans` |
| `/api/locale/en?redirect=/characters/3001?tab=skills` | 303 to `/characters/3001?tab=skills`, sets `locale=en` |
| Character detail with `locale=en` vs `vi` | English name "Ridon" vs Vietnamese "Rydon" — the synced translation is actually used |
| Public `https://sisyphus.share.zrok.io/` | **502** — zrok/OpenZiti edge-router connectivity failures (`context deadline exceeded`, connection aborted, DNS failure). Local production is healthy; the public tunnel is not. |

The public tunnel failure is infrastructure/network-side, not a build or application failure. No DNS, domain, or hosting provider was changed.

## 11. BLOCKED / NOT TESTED

| Item | Status | Reason |
| --- | --- | --- |
| Add or remove a language in the **real** Crowdin project | BLOCKED | No local Crowdin token; changing the live project was not authorized/performed. The code path is covered by fixture tests and the real project list is read from the API. |
| Post-change scheduled 30-minute run | NOT TESTED | The next scheduled execution had not occurred at report time; the cron is configured and previously active. |
| Public production URL | BLOCKED | `sisyphus.share.zrok.io` returns 502 because the zrok/OpenZiti tunnel cannot reach its edge routers from this network. |
| Continuous production watcher | NOT RUNNING | The watcher exists but was not running; a single deployment was performed with the same script. |
| Visual regression on physical mobile devices | NOT TESTED | Viewport-level Chromium checks (390 px) passed; no physical device was available. |
| UI strings for a brand-new language | PARTIAL | New languages fall back to the English UI catalogue until a message catalogue is added; content translations still work. |

## Final hardening addendum (2026-12-09)

- **Scheduled-run evidence (precise).** Scheduled run `48228898706`
  (`2026-12-09T04:29:47Z`, `schedule`, `success`) executed a real download sync
  (`SYNC_ENABLED=true` in its log) in the 2-language era, before the v2 changes;
  no scheduled run has fired since, so the post-v2 scheduled trigger remains
  NOT OBSERVED (see the v2 update at the end of this file). Manual syncs
  (run `48274500784`, PR #24 → `1938dea`, PR #26 → `71a2224`) kept the registry
  current: 11 configured
  target languages, 2 translation-ready/selectable (`en`, `vi`), source `zh`.
  The dropdown now renders all 11 configured languages, with the 9 not-ready
  ones disabled (`aria-disabled`, "Not synced"/"Chưa đồng bộ").
- **Production watcher running.** PID `8028`, 300 s interval; deployments
  observed `192028d → f6290f5` (06:32:39Z → 06:50:45Z), `b368226` (10:32:55Z),
  `e315c5b` (12:43:20Z). Candidate verification was hardened again (bind
  pre-check, PID re-verification, `EADDRINUSE` detection, asset identity;
  7 regression tests) — see `production-translation-delivery-report.md` §3.
  The public URL returned HTTP 200 during this acceptance (local `<h1>` and
  public `<h1>` both verified for EN/VI on `/characters/3001`).
- **Browser QA (final).** `qa/scripts/language-selector-qa.mjs` drove real
  Chromium (Termux `headless_shell`) against production: **36 PASS, 0 FAIL,
  2 GAP**. Passing includes open/outside-close/Escape-close, EN+VI selection
  preserving route and query, current-locale highlight following selection,
  native names/codes, disabled not-ready options, scrollable capped list
  (643px content vs 414px viewport), all five required viewports with no
  horizontal overflow, HTTP 400 for the non-selectable `de` locale with
  default-locale fallback for a `de` cookie, and a clean console.
  GAPs: no ArrowDown/ArrowUp focus movement between options, and focus is not
  returned to the trigger after Escape (lands on `<body>`). Screenshots and
  `results.json` are in `qa/reports/latest/language-selector/` (git-ignored).
- **Translation trace.** Key `Heroname.3001`: Crowdin string 4703
  (EN `Ridon`, VI `Rydon`) → `data/crowdin/{en-US,vi-VN}/…textmap.json` on
  `main` → `build-data.mjs` → `data/normalized` → DOM `<h1>` on
  `/characters/3001` (local and public). Full chain in
  `production-translation-delivery-report.md` §4.

The “BLOCKED / NOT TESTED” table in §11 is updated accordingly: the
production-watcher row moves to PASS (running, auto-deploying); the
scheduled-run row stays NOT OBSERVED post-v2 (run `48228898706` predates v2, see
above); real Crowdin remove/duplicate-language and physical-device rows remain
BLOCKED/NOT TESTED; the public-URL row is intermittent-infrastructure rather
than hard-blocked.

## Final acceptance question

**Can the website now discover the real Crowdin language count, update the dropdown, and sync the corresponding translations without manual code edits?**

**YES for the verified end-to-end path: Crowdin API → language registry → dropdown → approved translation download → data build → production server (2/2 configured languages, PR #18 merged, production `192028d`).**

**Not yet a complete YES for a live add/remove operation:** the actual addition or removal of a language in the real Crowdin project could not be exercised because there is no local Crowdin credential and the live project was not mutated. That specific step is BLOCKED; fixture tests cover new/disabled/duplicate languages, but they are not claimed as live Crowdin results.

---

## Update 2026-12-09 (Localization v2)

- The real Crowdin project changed from 2 to 11 target languages during the work
  (`fr, de, it, ja, ko, pt-PT, ru, en, vi, id, th`). The registry was refreshed from the API and
  now reports **11 configured, 2 ready (`en`, `vi`), 2 selectable, 3 website locales**.
- Readiness was corrected: an exported file no longer counts as ready. Only files containing
  actually translated strings do. The 9 languages at 0% remain in the dropdown as disabled
  (`Chưa đồng bộ`) and are not selectable (`/api/locale/ja` and `/api/locale/de` return 400).
- Empty exports for not-ready languages are pruned (54 files); `en`/`vi` files are never touched.
- The production watcher is now running (PID `8028`) and has automatically deployed new main
  commits (`e3a6d5d`, `71a2224`, `b368226`) with health checks and rollback safety.
- Public production EN/VI DOM was verified when the tunnel was reachable:
  `html lang=en` with `Ridon`, `html lang=vi` with `Rydon`; locale redirect keeps query parameters.
- Browser QA with the expanded 12-option dropdown: **47/47 checks passed** across
  360×800, 390×844, 768×1024, 1366×768 and 1440×900.
- The zrok/OpenZiti public tunnel is intermittently unavailable (502/timeouts); retries return 200.
  This is infrastructure, not an application failure.
- The **scheduled** Crowdin run after enable is still not observed; GitHub has not fired the
  `*/30 * * * *` cron since 04:29Z. Manual syncs are not counted as scheduled-run evidence.
- Live language **removal/disable** and **duplicate locale spelling** remain NOT TESTED because
  they require changing the real Crowdin project. Addition was observed for real (2 → 11).

Full delivery evidence: `docs/localization/production-translation-delivery-report.md`.

