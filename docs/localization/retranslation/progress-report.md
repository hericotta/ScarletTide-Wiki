# Retranslation Progress Report

Generated 2026-12-10. This is a checkpoint, not a completion claim.

## Per-locale progress

| Locale | Existing | Seed candidates | Full candidate set | Last completed batch | Status |
| --- | ---: | ---: | --- | --- | --- |
| en | 9,923 TM pairs | 6 | NOT STARTED (already ~95% translated) | `seed-<checksum>` | in-progress |
| vi | 1,370 XLIFF segments | 6 | NOT STARTED (1,370 existing to re-review) | `seed-<checksum>` | in-progress |
| fr | 0 | 6 | NOT STARTED | `seed-<checksum>` | in-progress |
| de | 0 | 6 | NOT STARTED | `seed-<checksum>` | in-progress |
| it | 0 | 6 | NOT STARTED | `seed-<checksum>` | in-progress |
| ja | 0 | 6 | NOT STARTED | `seed-<checksum>` | in-progress |
| ko | 0 | 6 | NOT STARTED | `seed-<checksum>` | in-progress |
| pt-PT | 0 | 6 | NOT STARTED | `seed-<checksum>` | in-progress |
| ru | 0 | 6 | NOT STARTED | `seed-<checksum>` | in-progress |
| id | 0 | 6 | NOT STARTED | `seed-<checksum>` | in-progress |
| th | 0 | 6 | NOT STARTED | `seed-<checksum>` | in-progress |

Total seed candidates: **66** (6 representative strings × 11 locales, including 6 live-confirmed defective VI strings) plus **7 VI corrections** (batch 2, all 13 confirmed defects covered). The batch id and source-key checksum are recorded in each `data/localization/candidates/<locale>/manifest.json`.

## Infrastructure completed

- Intelligence layer: TM (9,923 EN pairs; 2,542 VI pairs), terminology (127 source-enum terms + 34 EN phrase observations), source-context index (6,278 keys), locale profiles (11 enabled + zh), quality rules, VI style profile.
- Seven agent skills with contracts.
- Evidence docs: translator methodology, game reference study, multilingual style guide, methodology, terminology governance, quality standard.

## Resume instructions

1. `node scripts/localization/build-multilingual-intelligence.mjs --check` and `node scripts/localization/build-candidate-seed.mjs --check` must pass.
2. Read the locale manifest, skip keys whose checksum is already completed.
3. Translate in deterministic category batches with the skills; store under `data/localization/candidates/<locale>/`.
4. Never write to Crowdin without owner authorization.

## Honest status

The full retranslation of 10,396 TextMap keys (+ game-table units) for 11 locales is **not complete**. The pipeline, evidence, skills and seeded candidate sets are complete; the remaining work is bulk batch execution requiring sustained LLM worker time.
