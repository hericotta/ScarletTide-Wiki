# Vietnamese Translator Style Profile — Methodology Analysis

This document analyses *how* the existing Vietnamese translator(s) worked. Quantitative metrics live in the authoritative companion `vietnamese-style-profile.md` (+ `data/localization/intelligence/vi-style-metrics.json`); they are not duplicated here. Machine-readable rules: `data/localization/intelligence/vi-style-profile.json`.

Status: PASS (SCOPED) for the committed XLIFF corpus (1,370 translated/final segments). Not a live full-corpus read, not a glossary, not approval evidence.

## 4.1 Linguistic analysis

| Dimension | Observed behaviour | Evidence |
| --- | --- | --- |
| Word choice | Native Vietnamese verbs for effects (`gây`, `hồi`, `khiêu khích`) with Sino-Vietnamese compounds retained for stats (`Sát Thương Vật Lý`, `Tấn Công`, `Phòng Ngự`) | `DesAXE_Attack_1`, `DesAXE_Attack_2` |
| Sentence structure | Source clauses split into full Vietnamese sentences; conditions/cooldowns moved to a `CD:` tail | `DesAXE_Attack_1` ends `…\nCD: 1,5s.` |
| Word order | SVO; modifiers follow the noun (`kẻ địch gần nhất trong phạm vi 5m`) | `DesAXE_Attack_1` |
| Formality | Neutral game register; no honorifics in skill text | corpus metrics |
| Narrative tone | Character-specific; mixed pronouns (`cậu/anh/bạn/mình`) rather than one global rule | address-term table in the style profile |
| Conciseness | Adds explanatory clauses (`đầy khí thế`, `Khi tiếp đất`) beyond the source | `DesAXE_Attack_2` |
| Terminology consistency | Capitalized stat compounds are consistent (`Sát Thương Vật Lý`, `Tấn Công`) | terminology observations |
| Sino-Vietnamese vs native | Hybrid: stats in Sino-Vietnamese, actions in native verbs | both examples |
| Cultural references | Chinese-specific imagery (`顺势扫弦`) adapted to natural action wording | `DesAXE_Attack_1` |
| Localization vs literal | Leans meaning-first for prose, but literal for numbers/units | see 4.2 |

## 4.2 Semantic analysis

- **Implicit subjects / omitted pronouns:** supplied from game context (`của mục tiêu` added in `DesAXE_Attack_1` — but this is an *addition*: 最大生命 means the caster's max HP in the source. Classified potentially inaccurate.)
- **Ambiguous Chinese grammar:** 每第3下 → `Cứ mỗi đòn đánh thứ 3` (correct reading: every 3rd hit).
- **Multiple meanings:** 攻击 rendered as `Tấn Công` (stat) while action verbs use `tấn công`/`đánh` contextually.
- **Context-dependent nouns:** 码 (range unit) rendered `m`; one approved string renders it as `1s` (confirmed defect #9).
- **Skill/item names:** title case preserved in stat compounds, sentence case elsewhere.
- **Narrative subtext:** kept through added rhythm words rather than literal gloss.
- **Technical descriptions:** numbers and cooldowns preserved, decimal comma used (`1,5s`) per Vietnamese typography.

Decision heuristic observed: **literal for mechanics and numbers, meaning-first for narrative flow** — with occasional over-reach into mechanics (the defects below).

## 4.3 Translation decision classification (real examples)

| Class | Example | Key / string id | Evidence |
| --- | --- | --- | --- |
| Accurate and reusable | `Dùng Chiến Phủ Cầm chém kẻ địch gần nhất trong phạm vi 5m…` | `DesAXE_Attack_1` / 1549 | Faithful range/damage/condition |
| Contextually adapted | `Nhảy vào giữa đội hình địch, tạo dáng anh hùng đầy khí thế` | `DesAXE_Attack_2` / 1551 | Natural idiom for 摆出英雄姿势 |
| Terminology-sensitive | `Sát Thương Vật Lý`, `Tấn Công` capitalization | corpus-wide | Consistent compound terms |
| Creative localization | `thuận thế quét dây đàn` for 顺势扫弦 | `DesAXE_Attack_1` / 1549 | Musical metaphor kept |
| Potentially inconsistent | `Leo tháp · Tăng sát thương…` for 加攻 (ATK) | `Buff.json#0.Comment` / 25381 | Attack rendered as damage |
| Potentially inaccurate | `…7% HP tối đa của mục tiêu` (owns max HP added) | `DesAXE_Attack_1` / 1549 | Adds target ownership absent in source |
| Ambiguous, needs review | `…phạm vi 1s…` for 11码 | `DesRTW-5_Attack_1` / 1775 | Unit converted to time (confirmed defect) |

Additional live-confirmed defects (full list: `docs/localization/retranslation/vi-retranslation-inventory.md`): placeholder loss (`CookLevelUpgrade_Des` 1123), truncated target (`AvgSummary.3002bb` 145), mixed Chinese prefix (`BlueprintDes.30023` 299), wrong percentages/durations (`DesRydon_Ultimate_2` 1815, `DesSeverin_Ultimate_4` 1889).

## 4.4 Translator style profile (summary)

- **Voice:** friendly game-master; prose slightly expanded (aggregate length ratio ~3.6–3.8×), stats kept terse and capitalized.
- **Grammar:** native Vietnamese order; sentence splitting at Chinese commas/semicolons; `CD:` tail convention.
- **Terminology:** Sino-Vietnamese for stat nouns, native verbs for actions; consistent capitalization of stat compounds.
- **Skill descriptions:** `<effect>. CD: <n>s.` shape; ranges in `m`; percentages attached to `Tấn Công`/`HP tối đa`.
- **Narrative:** speaker-specific pronouns; no single pronoun scheme.
- **Exceptions/known inconsistencies:** mixed pronoun conventions; occasional added explanatory clauses; the 13 confirmed defects.
- **Rules extracted:** VI-R01…R07 in `vi-style-profile.json`.

Caveat: these are observations from a committed snapshot. They are not an approved style guide, and no existing translation is assumed correct.
