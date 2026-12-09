# Nine zero-percent languages — coverage audit (2026-12-09)

Source of truth at audit time: Crowdin API project `950551` + `data/localization/languages.json`
(generated 2026-12-09T14:34:04Z by the Crowdin sync workflow). No language list is hardcoded here;
ids/locales below are copied from that snapshot.

UI message keys in `src/lib/i18n.ts`: **332 unique keys** (vi/en/zh catalogues share the same key set).
Crowdin project phrases (game content files): **13,229 total**.

| Crowdin id | Locale | Website locale | UI keys translated | UI keys approved | Game phrases translated/approved | Usable exported strings | Selectable |
| --- | --- | --- | --- | --- | --- | --- | --- |
| de | de-DE | de | 0 / 332 | 0 / 332 | 0 / 13,229 | 0 | no |
| fr | fr-FR | fr | 0 / 332 | 0 / 332 | 0 / 13,229 | 0 | no |
| id | id-ID | id | 0 / 332 | 0 / 332 | 0 / 13,229 | 0 | no |
| it | it-IT | it | 0 / 332 | 0 / 332 | 0 / 13,229 | 0 | no |
| ja | ja-JP | ja | 0 / 332 | 0 / 332 | 0 / 13,229 | 0 | no |
| ko | ko-KR | ko | 0 / 332 | 0 / 332 | 0 / 13,229 | 0 | no |
| pt-PT | pt-PT | pt-PT | 0 / 332 | 0 / 332 | 0 / 13,229 | 0 | no |
| ru | ru-RU | ru | 0 / 332 | 0 / 332 | 0 / 13,229 | 0 | no |
| th | th-TH | th | 0 / 332 | 0 / 332 | 0 / 13,229 | 0 | no |

For comparison: `en` 12,916/13,229 phrases approved (usable strings 10,098), `vi` 1,370/13,229
approved (usable strings 1,187). Both are selectable; en/vi UI catalogues exist in `i18n.ts`.

## Root cause per language

**Absent data**, not a workflow or registry failure:

- Crowdin API reports 0 translated and 0 approved phrases for each of the nine.
- The repository contains no translation directories for them (their empty Crowdin exports were
  pruned by `scripts/crowdin/prune-untranslated.mjs` because they contained zero usable strings).
- Registry correctly marks them configured but not ready / not selectable; `/api/locale/<code>`
  returns 400 for them.

There is no separate Crowdin file for UI messages, so Crowdin progress measures game-content
coverage. UI catalogues for these languages do not exist in `i18n.ts` either.

## Recovery options (owner/translator input required)

1. Translate game content in Crowdin for a language until exports contain usable strings;
   the registry then promotes it automatically on the next sync (no code change).
2. Optionally add a UI catalogue for the language in `src/lib/i18n.ts` (332 keys, placeholders
   preserved) before enabling it for full UI localization; until then UI falls back to English
   while content translations display.
3. Validation before enabling: usable strings > 0, validator passes (placeholders, HTML,
   secrets), data build/validate pass, locale API returns 303, cookie/redirect unchanged.

No translations were fabricated, copied from English/another language, or auto-approved for this audit.
