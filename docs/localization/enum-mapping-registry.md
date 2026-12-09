# Enum & Code Presentation Registry

Implementation: `src/lib/enum-display.ts`. Raw ids/tokens always remain in data and in filter `value`s; only display text is mapped. Unverified ids resolve to explicit localized fallbacks — names are never invented or inferred from ordering.

## Verified mappings

### Equipment positions (8–13)

Evidence: cross-tab of normalized `equipment.json` position ↔ icon suffix, plus `UI.Equip.Slot.*` zh names in `data/source/StringCn_zh-Hans.textmap.json`.

| ID | Icon suffix | Key | zh | en | vi |
| --- | --- | --- | --- | --- | --- |
| 8 | cap | equipPos.headwear | 头饰 | Headwear | Phụ kiện đầu |
| 9 | choker | equipPos.neck | 颈饰 | Neck | Trang sức cổ |
| 10 | top | equipPos.top | 上装 | Top | Áo trên |
| 11 | shorts | equipPos.bottom | 下装 | Bottom | Quần dưới |
| 12 | socks | equipPos.legwear | 腿饰 | Legwear | Phụ kiện chân |
| 13 | shoes | equipPos.shoes | 鞋 | Shoes | Giày |

Other ids → `equipPos.unknown` ("Unverified slot").

### Skill types

Evidence: `SkillType*` TextMap keys.

| Token | Key | zh | en | vi |
| --- | --- | --- | --- | --- |
| SkillTypeAttack | skillType.attack | 伤害技能 | Attack skill | Kỹ năng tấn công |
| SkillTypeHeal | skillType.heal | 回复技能 | Healing skill | Kỹ năng hồi phục |
| SkillTypeAuxiliary | skillType.auxiliary | 辅助技能 | Support skill | Kỹ năng hỗ trợ |
| SkillTypeDefense | skillType.defense | 防御技能 | Defense skill | Kỹ năng phòng thủ |

Data currently uses Attack/Heal/Auxiliary (+ null). Unknown/null → `skillType.unknown`.

### Item types (ItemDB categories)

Tokens originate from source ItemDB table names in the data build; zh/en/vi labels are UI-authored category words (consistent with existing `typeLabel` vocabulary, e.g. SubCard → Tidemark/汐痕）.

| Token | Key | zh | en | vi |
| --- | --- | --- | --- | --- |
| Material | itemType.material | 材料 | Material | Nguyên liệu |
| EquipName | itemType.equipName | 装备 | Equipment | Trang bị |
| Blueprintname | itemType.blueprint | 蓝图 | Blueprint | Bản thiết kế |
| Expitem | itemType.expItem | 经验道具 | EXP item | Đạo cụ kinh nghiệm |
| SubCardName | itemType.subCard | 汐痕 | Tidemark | Vết Triều |
| Resource | itemType.resource | 资源 | Resource | Tài nguyên |
| Useable | itemType.usable | 可用物品 | Usable item | Vật phẩm sử dụng |
| Medic | itemType.medic | 药品 | Medicine | Thuốc |
| Food | itemType.food | 食物 | Food | Thức ăn |
| Box | itemType.box | 宝箱 | Box | Hộp quà |
| Exp | itemType.exp | 经验 | EXP | Kinh nghiệm |

Unknown/null → `itemType.unknown`.

## Unverified — explicit fallbacks (BLOCKED)

No verified id→name source exists in the repo for the following. The UI shows the generic localized fallback; adding a name requires a verified source table first.

| Code set | Function | Fallback key |
| --- | --- | --- |
| Enemy strong/weak element (1–5) | `enemyElementLabel` | enemies.elementUnknown |
| Enemy career (1–4) | `enemyCareerLabel` | enemies.careerUnknown |
| Enemy unit damageType/occupation/position | inline generic | common.unverifiedValue |
| Stage type / hard / consume type | `stageTypeLabel` / `stageHardLabel` / `stageConsumeTypeLabel` | stage.typeUnknown / stage.difficultyUnknown / stage.consumeUnknown |
| Recipe lifeSkillType | `lifeSkillTypeLabel` | recipes.lifeSkillUnknown |
| Source-item numeric itemType (1,2,3,4,9,10,11) | `itemTypeLabel` (no match) | itemType.unknown |
| Attribute type ids 14–20, 5000-series | attribute registry fallback | attr.unknown |

Note: TextMap contains name vocabularies for these domains (e.g. `Enum.Element*`, `Enum.Career*`, `Enum.Position*`) but no repo source binds numeric ids to those names, so no binding was assumed.

## Search subtitle/text presentation (UX-021)

Search-index subtitles and excerpts embed raw tokens (e.g. `SkillTypeAttack · Rydon_Attack_1`). Displayed copies are localized at render time by `localizeSearchSubtitle` / `localizeEnumTokens` in `enum-display.ts` (used by the `/search` page and the GlobalSearch dialog). The index and `/api/search` payloads keep original values.

## Localization resolver fallback (UX-021)

`t()` in `src/lib/i18n.ts` never returns the internal key. Resolution order: requested locale → en → vi → localized generic ("Unverified" / "Chưa xác minh" / "未验证", else `—`). Missing keys are therefore invisible as keys; dictionaries are additionally kept complete (617 keys × vi/en/zh at UX-021 baseline, verified by script).

## Adding a verified mapping

1. Cite the source (table/TextMap key) in this file.
2. Add i18n keys (`vi`/`en`/`zh`) and the registry entry.
3. Cover with unit tests (`tests/presentation-format.test.mjs`) and, for rendered surfaces, QA tests (`qa/src/functional/presentation.mjs`).
