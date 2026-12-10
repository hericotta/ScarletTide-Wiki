# Retranslation Inventory Report

**Status: PASS (SCOPED).** Live Crowdin project configuration was read read-only on 2026-12-10; translation bodies come from committed exports (XLIFF/JSON), not a new full API export.

## Live project configuration (Crowdin API, read-only, 2026-12-10)

| Field | Value |
| --- | --- |
| Project | `950551` — "Thủy Triều Đỏ: ZeroERA" (`sca-tid-zeroera`) |
| Source language | `zh-CN` (Chinese Simplified) |
| Target languages (11) | `fr, de, it, ja, ko, pt-PT, ru, en, vi, id, th` |
| Type | file-based |
| TM / glossary assigned | TM `766503`, glossary `749823` |
| QA checks | active setting `qaCheckIsActive=false`; categories configured (variables, tags, numbers, ICU, …) |
| Pre-translation | TM/MT/AI pre-translate all disabled |

The target list is re-read, not assumed from earlier documentation. Localization sync reads it dynamically from `data/localization/languages.json`.

## Translation inventory (evidence-based)

Source corpus: TextMap 10,396 keys (+ game tables; 13,229 Crowdin phrases total, 217,388 words).

| Locale | Existing translations | Approved | Untranslated | Identical to source | Placeholder strings in source |
| --- | ---: | ---: | ---: | ---: | ---: |
| en | 9,923 non-empty (committed export) | 12,916 phrases per API | remainder | 175 | 900 |
| vi | 1,370 translated/final (XLIFF) + 1,213 TextMap export | 1,370 | 11,859 (XLIFF) | 41 | 900 |
| fr, de, it, ja, ko, pt-PT, ru, id, th | 0 | 0 | all | — | 900 |

Cross-checks and caveats (see `docs/localization/intelligence/inventory-and-coverage.md` for full evidence):

- Exported file ≠ translated proof: the XLIFF `approved` attribute covers only 17 units while the API has 1,125 approvals; approval resources are authoritative.
- EN text contains 175 strings identical to the Chinese source (proper nouns/symbols or untranslated) — counted, not assumed translated.
- 900 source keys contain placeholders/markup — these are the highest technical risk for all locales.
- 13 approved VI translations are live-confirmed defective (`vi-retranslation-inventory.md`).

## State model (used by all reports)

`untranslated` · `machine-candidate` · `human-reviewed candidate` · `crowdin-translation` · `crowdin-approved` · `legacy-secondary` · `tm-match` · `rejected`. No state is inferred from file presence.

## Missing dependency

A fresh full per-string API export (with authors/comments) was not performed; it requires paginated authenticated reads beyond this session's scope. Config-level reads above were live.
