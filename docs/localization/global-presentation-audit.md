# Global Semantic Presentation Audit

Date: 2026-12-09 · Cycle: UX-020 · Method: source-code render audit + normalized-data scans + TextMap source verification. No mapping was guessed; unverified ids use explicit fallbacks (see `enum-mapping-registry.md`).

## Scope

Public route groups audited (15): home, characters (+detail), equipment (+detail), items, source-items, skills (+detail), buffs (+detail), enemies (+detail), recipes (+detail), stages (+detail), story (+detail), tide-scars (+detail), drops, database, search. Raw data and API semantics were not modified; only the presentation layer changed.

Supporting scans:

- `‰` character in normalized data: **0 strings**. Permille exists as numeric fields (`*Mil`, `*PerMil`, skill rates, attribute type ids 4–13), so conversion belongs in the formatter layer, never in data.
- Verified name sources in repo: `Enum.AttrType*` (16 keys excl. Nil), `UI.Equip.Slot.*` (6), `SkillType*` (4) TextMap keys in `data/source/StringCn_zh-Hans.textmap.json`; `AttrPower.json`/`BattlePoint.json` Comment columns for attribute ids 1–13; equipment icon suffix cross-tab for positions 8–13.

## Findings and fixes

Severity: P0 = technical data/values leaked or wrong semantics; P1 = unlocalized terms/enums; P2 = formatting inconsistency.

| # | Sev | Surface | Was | Now |
| --- | --- | --- | --- | --- |
| 1 | P0 | Equipment detail suit bonuses | Raw JSON `[{"Type":16,"Val":150}]` rendered to users, hardcoded EN "2-piece/4-piece" | Localized attribute name + converted value via `formatAttributeType` (e.g. CRIT DMG 40%) |
| 2 | P0 | Story list | Internal dev comment rendered for 750/1214 entries (e.g. `affection-fix 11-25…StringCn key`) | Comment no longer rendered (still searchable server-side; data/API unchanged) |
| 3 | P0 | Skill/Talent rates | `(750‰)` parenthetical raw permille beside a `25.0%` value | Single converted percent via `formatPermilleAsPercent` (trailing zero trimmed); no ‰ anywhere in UI |
| 4 | P0 | Tidemark talent header | `#{talent.id}` internal-id chip + `Talent #id` fallback | Chip/fallback removed |
| 5 | P1 | Equipment position | Bare numbers in filter dropdown and `Position 8` EN chip | Verified slot names 8–13 (Headwear/Neck/Top/Bottom/Legwear/Shoes); filter values stay raw ids |
| 6 | P1 | Enemy detail | `AttrHp/AttrAtt/AttrDef`, `HpRate…`, hardcoded `Rating/Career`, raw element ids, unit comment (`Garbage_data（Monster 1001…）`), `InitCD`, `DropCoin/DropGoods1` | Registry attribute labels, localized rating chip, career/element explicit unverified fallbacks, unit comment hidden, localized headers |
| 7 | P1 | Skills list/detail | Raw `SkillTypeAttack` token, hardcoded `ultimate` chip | `skillTypeLabel` localized categories; ultimate chip localized |
| 8 | P1 | Items list/detail | Raw type tokens (`EquipName`, …) in dropdown, subtitles, detail stat | `itemTypeLabel` localized categories; numeric source-item types use generic fallback |
| 9 | P1 | Stages detail | Raw `stageType/stageHard/consumeType` numbers; raw `DropCoin/PlayerEXP/RebornTime` labels; `stage.level` label literally "CommentLevel" | Unverified fallbacks for type/hard/consume; localized stat labels; recommended-level label fixed |
| 10 | P1 | Character voices | Fallback showed internal `Comment` strings (e.g. `_Encounter`) | Generic localized profile label fallback |
| 11 | P1 | Recipes detail | Raw `lifeSkillType` value | Unverified fallback label |
| 12 | P2 | Character birthday | Raw float `12.7` / `2.1` (2.10 already corrupted by float) | `formatBirthday(raw.Birthday, locale)`: en `12/7`, vi `7/12`; no invented year, UTC-pinned |
| 13 | P2 | Numbers | `formatNumber` fixed to en-US grouping | Locale-aware grouping (vi-VN/zh-CN/en-US); default unchanged for legacy callers |
| 14 | P2 | Tide-scars level table | `HP‰` column with raw permille values | `HP%` header with converted values |
| 15 | P2 | StatChips (levels/growth/talents) | PascalCase field names with `Mil → ‰` text substitution, raw tooltip keys, `Attr 16` numeric labels | Attribute registry names + per-unit formatting; unknown attributes use generic label, no conversion |

## Counts

- Route groups audited: 15 public (+ detail subroutes).
- Attribute mappings registered: 19 field names, 13 numeric type ids.
- Enum mappings registered: 6 equipment positions, 4 skill types, 11 item types.
- TextMap keys used as verification sources: 26 (`Enum.AttrType*` 16, `UI.Equip.Slot.*` 6, `SkillType*` 4).
- Permille-bearing fields checked: skill rates (2), battle `*Mil`/`*PerMil` fields (14), enemy growth `*Mil` fields (6), numeric attribute types 4–13 (10).
- Internal comments hidden: story list entries with comments (750 records; rendering removed, data intact).

## No-leak / no-change areas

- Buffs detail: effect/condition already resolve through `Localized` display; no raw fields rendered.
- Database explorer: table names are the explicit subject of that raw-data browser page; entity type labels already localized. Intentionally unchanged.
- Character location/region/element/weapon: normalized character records have **no structured fields** for these — only free-text `baseinfo` (zh, partially vi). There is nothing semantic to format; rendering localized location names would require new verified source data. Tracked as BLOCKED below, not fabricated.
- Character `power` and enemy `rating`/`rank`: ordinal rank values shown as numbers under localized labels (like rarity stars). Retained as meaningful numbers.

## BLOCKED (no verified mapping in repo — explicit fallbacks in use)

| Area | Fallback in UI | Unblock condition |
| --- | --- | --- |
| Enemy strong/weak element ids 1–5 | "Unverified element" | Verified id→element source table |
| Enemy career ids 1–4 | "Unverified career" | Verified id→career source table |
| Enemy unit damageType/occupation/position | "Unverified" | Verified enum tables |
| Attribute type ids 14–20, 5000-series | "Attribute" + unconverted value | Verified id→name/unit table |
| Stage type/hard/consume ids | "Unverified …" labels | Verified enum tables |
| HP/ATK/DEF rate basis (10000), resist/search values | Raw numbers under localized labels | Verified unit semantics for Unit table fields |
| Source-item numeric itemType | "Unverified item type" | Per-source-table type mapping |
| Recipe lifeSkillType | "Unverified life skill" | Verified mapping |
| Character structured location/element/weapon | (not rendered; baseinfo text only) | Structured source fields in normalized data |

## Guarantees preserved

- Raw normalized data unchanged (presentation-only change; `data:validate` passes).
- Filter values remain raw ids/tokens (equipment position, item type) — only option labels changed.
- Search indexing/semantics untouched (story comments remain searchable server-side; hidden only in rendering).
- No double conversion: `formatTypedValue` converts once based on the declared unit of each registered attribute.
- New UI strings follow the existing pattern (vi/en/zh in `i18n.ts`); other target languages come from the dynamic Crowdin registry (`data/localization/languages.json`), not hardcoded lists. No translation was approved and no credential was used or committed.
