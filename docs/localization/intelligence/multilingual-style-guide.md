# Multilingual Style Guide

Machine-readable rules per locale live in `data/localization/intelligence/locale-profiles/<locale>.json` (authored guidance, `verified: false` until native review). This document is the human summary and the cross-locale contract.

Enabled targets are dynamic (Crowdin project 950551, verified 2026-12-10): `fr, de, it, ja, ko, pt-PT, ru, en, vi, id, th`; source `zh-CN`. Never hardcode this list in code.

## Universal contract (all locales)

1. Translate from Simplified Chinese directly; other locales are evidence, never a pivot.
2. Preserve placeholders (`{0}`, `%s`, `%d`), HTML tags, and every numeric literal exactly.
3. No Han characters in non-Chinese targets (proper nouns require explicit review).
4. Keep UI strings short and parallel; keep narrative register per speaker.
5. Use the plural categories declared by the project API for the locale (RU has four).
6. Terminology comes from the governance layer; new renderings are `proposed`, never `approved`.
7. Never reuse a confirmed-defective approved string.
8. One punctuation system per string: no mixed Chinese full-width and locale punctuation.

## Per-locale essentials

| Locale | Script | Key rules | Register | Plurals |
| --- | --- | --- | --- | --- |
| en | Latin | SVO, sentence case prose, Oxford comma | Neutral, second person | one/other |
| vi | Latin+diacritics | SVO, modifiers after noun; mixed address terms per voice | Per character | other |
| fr | Latin | Noun-adjective order; spaces before : ; ? !; « guillemets »; vouvoiement | Formal UI | one/other |
| de | Latin | Verb-second; all nouns capitalized; compounds can overflow UI | Siezen | one/other |
| it | Latin | Adjectives after nouns; tu for games; « » or “ ” | Informal-consistent | one/other |
| pt-PT | Latin | European Portuguese (utilizador, a carregar); no BR gerund | Third person formal | one/other |
| ru | Cyrillic | Case agreement; «ёлочки»; four plural forms | Neutral вы | one/few/many/other |
| ja | Han/Kana | SOV; です・ます for UI descriptions; full-width 。、 | Polite + persona | other |
| ko | Hangul | SOV; 합니다체 for UI; no Chinese punctuation | Formal polite | other |
| id | Latin | SVO; Anda for UI; consistent active verbs | Neutral formal | other |
| th | Thai | No word spaces; clause spaces only; compact UI | Polite neutral | other |

## Numbers and units

- Latin locales: comma thousands / dot decimal except vi, id (dot thousands / comma decimal) and fr (narrow space / comma).
- Percentage: attach `%` directly in most locales; French uses a no-break space before `%`.
- Never convert game units (per-mille values follow the attribute registry conversion, not locale preference).

## Proper-noun policy

- Character names: follow the verified name layer (`title`/`titleVi`/`titleEn` in normalized data) where present; otherwise transliterate per locale with a recorded decision.
- Do not invent Latin names for unverified entities; keep the source name and mark `pending`.

## Review requirement

Every profile is authored guidance. Before any locale is approved for production, a native-speaker review must validate a representative sample (≥30 strings covering UI, skill, item, story) and update `verified` to `true` with evidence.
