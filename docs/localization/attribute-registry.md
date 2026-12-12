# Attribute Registry

Implementation: `src/lib/attribute-registry.ts` (+ i18n keys `attr.*` in `src/lib/i18n.ts`).
Formatters: `formatTypedValue` / `formatPermilleAsPercent` in `src/lib/format.ts`.

Data flow everywhere: Raw Game Data → Semantic Mapping (this registry) → Localization (`t()`) → Formatting (unit-aware) → UI. Components never format attribute ids or permille values themselves.

## Unit semantics

| Unit | Meaning | Display |
| --- | --- | --- |
| `flat` | plain count/stat (ATK 97) | locale-grouped number, no suffix |
| `permille` | 千分比 (‰), schema suffix `Mil`/`PerMil` | value ÷ 10 + `%`, trailing zeros trimmed (400 → `40%`, 25 → `2.5%`) |

Conversion happens exactly once, inside `formatTypedValue`. Fields without a verified unit are never converted.

## By field name (`ATTRIBUTE_FIELDS`)

Verified via `Enum.AttrType*` TextMap keys (zh names in `data/source/StringCn_zh-Hans.textmap.json`):

| Field | Key | Unit | zh (TextMap) |
| --- | --- | --- | --- |
| AttrTypeHp / hp | attr.hp | flat | 最大血量 |
| AttrTypeAtt / att | attr.atk | flat | 攻击 |
| AttrTypeDef / def | attr.def | flat | 防御 |
| AttrTypeHpPerMil | attr.hp | permille | (field suffix) |
| AttrTypeAttPerMil | attr.atk | permille | (field suffix) |
| AttrTypeHitMil / hitMil | attr.hit | permille | 命中 |
| AttrTypeEvaMil / evaMil | attr.eva | permille | 闪避 |
| AttrTypeCriMil / criMil | attr.cri | permille | 暴击 |
| AttrTypeCriResMil / criResMil | attr.criRes | permille | 暴击抗性 |
| AttrTypeBlockMil / blockMil | attr.block | permille | 格挡 |
| AttrTypeBlockStrMil | attr.blockStr | permille | 格挡强度 |
| AttrTypePierceMil | attr.pierce | permille | 穿透 |
| AttrTypePierceStrMil | attr.pierceStr | permille | 穿透强度 |
| AttrTypeCriDmgMil / criDmgMil | attr.criDmg | permille | 暴击伤害 |
| AttrTypeCriDmgRedMil | attr.criDmgRed | permille | 暴击减伤 |
| AttrTypeHealMil | attr.heal | permille | 治疗加成 |

## By numeric type id (`ATTRIBUTE_TYPES`)

Verified via `AttrPower.json` and `BattlePoint.json` Comment columns (identical id→name tables):

| ID | Key | Unit | Comment (zh) |
| --- | --- | --- | --- |
| 1 | attr.atk | flat | 攻击 |
| 2 | attr.def | flat | 防御 |
| 3 | attr.hp | flat | 血量 |
| 4 | attr.hit | permille | 命中千分比 |
| 5 | attr.eva | permille | 闪避千分比 |
| 6 | attr.cri | permille | 暴击千分比 |
| 7 | attr.criRes | permille | 抗暴击千分比 |
| 8 | attr.block | permille | 格挡千分比 |
| 9 | attr.pierce | permille | 穿透千分比 |
| 10 | attr.criDmg | permille | 暴击伤害千分比 |
| 11 | attr.criDmgRed | permille | 暴击减伤千分比 |
| 12 | attr.blockStr | permille | 格挡强度千分比 |
| 13 | attr.pierceStr | permille | 穿透强度千分比 |

## Fallback policy

- Unknown field or id (e.g. attribute ids 14–20, 5000-series): label = generic localized "Attribute", value shown unconverted, `known: false`. Names/units are never guessed.
- `StatChips` accepts field names, `attrType:<id>` reducer keys (new), and legacy `Attr <id>` keys; raw field names are never rendered or exposed in tooltips.
- Missing translations fall back through the existing `t()` chain (vi/en/zh in code; other Crowdin target languages via the dynamic registry). The raw TextMap key is never used as a public fallback.
- vi/en attribute names are UI-authored game terms registered as i18n keys (zh verified from TextMap above); they sync to other languages through the existing Crowdin workflow. No Crowdin approval was performed.

## Metadata (UX-021)

Every registered definition carries `category` (`core` for flat stats, `rate` for permille rates — presentation grouping only) and `verified: true` (set only for the TextMap/AttrPower-backed mappings above). Unregistered ids/fields have no definition and use the generic fallback below; there is deliberately no way to register a guessed mapping in code review without citing a source here.

## Consumers

`StatChips.svelte` (character/tidemark levels & breaks, enemy growth, talent AttrList), equipment detail suit bonuses, skill/talent rate panels (via `formatPermilleAsPercent`), tide-scars HP% column, enemy detail stat labels.
