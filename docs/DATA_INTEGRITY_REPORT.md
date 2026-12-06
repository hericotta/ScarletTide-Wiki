# ZEROERA Data Integrity Report

> Historical Phase 0 report. The implemented layered translation pipeline resolves 2,036 VI keys: 1,164 direct Crowdin keys, 669 secondary-source keys, and 203 exact-text reuse keys. See `docs/TRANSLATION_POLICY.md` and `PROGRESS.md` for current results.

**Generated:** 2026-12-06
**Scope:** The five named source inputs plus the JPEG asset category.
**Status:** Read-only analysis complete. No source file modified.

---

## 1. Result summary

| Area | Result | Gate |
|---|---|---|
| Game tables | 156 tables, 14,286 records, 0 malformed, 0 duplicate IDs within tables | **PASS** |
| Empty tables | 5 empty tables | **WARN** |
| Chinese TextMap | 10,396 raw keys, 5 whitespace-suffixed keys, 4 post-trim collisions with different text | **WARN** |
| XLIFF | 13,229 units; only 1,168 keys have usable VI targets; 2,590 non-TextMap keys; 171 duplicate keys; 4 key conflicts | **FAIL as complete VI source** |
| Item database | 382 records, 377 unique IDs, 5 duplicate-ID pairs, 26 empty descriptions | **WARN** |
| Item/source overlap | 145 shared unique IDs, 232 item-DB-only IDs, 145 source-only IDs | **WARN** |
| Images | 100 JPEGs, 2 confirmed official banners, 0 entity-mapped verified assets | **FAIL as media source** |
| Provenance | Source files hashable; item DB not in legacy manifest; images have no manifest | **WARN** |

**Conclusion:** the game tables and Chinese TextMap are safe canonical sources. The XLIFF cannot be imported as a complete VI locale. The Chinese item database is usable as a separate authoritative catalog but must not be joined to game tables by bare ID. Images cannot populate media slots yet.

---

## 2. Method

- SHA-256 every named source file.
- Parse every JSON file with UTF-8 BOM support.
- Verify ZIP listing and count all 156 table files.
- Parse XLIFF 1.2 with `xml.etree.ElementTree`.
- Match localization by exact `resname` / TextMap key, never by display name.
- Normalize quoted keys for comparison only; preserve raw keys for storage.
- Compare item records by `id` and by resolved Chinese name where a source record exists.
- Inspect image headers for dimensions and visually inspect candidate game assets.
- Compute all counts directly from the files; no derived report was trusted blindly.

---

## 3. Game table integrity

### 3.1 Counts

| Metric | Value |
|---|---:|
| Tables | 156 |
| Records | 14,286 |
| Empty tables | 5 |
| Tables with no candidate ID | 5 |
| Duplicate IDs within a table | 0 |
| Malformed JSON | 0 |
| Non-object rows | 0 |
| Root type | `array` for all 156 tables |

**Empty tables:** `Activity`, `Blueprint`, `EquipLevelUP`, `SkinVoice`, `VoiceFestival`. These are empty in the source, not failed imports.

### 3.2 ID integrity

- All non-empty tables expose `ID`.
- No table has an `Id`, `id`, or `uid` primary field in the source tables.
- No duplicate IDs were found within any individual table.
- IDs are **not globally unique**. They collide across tables by design.

Six IDs collide across the item-related tables:

| ID | Tables |
|---:|---|
| 410001 | `Goods`, `EquipMaterial` |
| 410002 | `Goods`, `EquipMaterial` |
| 410003 | `Goods`, `EquipMaterial` |
| 420001 | `Goods`, `SubCardMaterial` |
| 420002 | `Goods`, `SubCardMaterial` |
| 420006 | `Goods`, `SubCardMaterial` |

**Required identity:** `source_table + ':' + ID`. A global ID map would silently corrupt links.

### 3.3 Field integrity

- Field sets differ per table; no shared schema is enforced.
- No JSON Schema, required-field list, enum contract, or foreign-key constraint exists.
- `Monster` uses the source spelling `MosterHeadIcon` (missing “n”). Preserve it exactly; do not “fix” it in raw storage.
- `Comment` fields frequently contain Chinese editorial notes, not public locale text.
- Some numeric fields use unverified enum semantics (`Type`, `SourceType`, `Position`, `BattleRole`, etc.). Do not infer meanings.

**Gate:** build a per-table schema registry; preserve raw records; never coerce unknown fields.

---

## 4. Chinese TextMap integrity

### 4.1 Counts

| Metric | Value |
|---|---:|
| Raw keys | 10,396 |
| Keys with leading/trailing whitespace | 5 |
| Keys unique after trimming | 10,392 |
| Collisions after trimming | 4 |
| Values that are empty | 0 |

### 4.2 Whitespace collisions

These keys differ only by a trailing space and contain **different text**:

| Raw key A | Raw key B | Problem |
|---|---|---|
| `DesIgna_Attack_1` | `DesIgna_Attack_1 ` | Different descriptions |
| `DesServal_Ultimate_1` | `DesServal_Ultimate_1 ` | Different descriptions |
| `NameIgna_Attack_1` | `NameIgna_Attack_1 ` | Different names |
| `NameServal_Ultimate_1` | `NameServal_Ultimate_1 ` | Different names |

A fifth whitespace key, `Heroino.Voicelist `, has no trimmed collision.

**Gate:** preserve raw keys. Match exact first. If a whitespace-normalized match is used, report it as a candidate; never merge the two records silently.

### 4.3 Localization coverage vs entity fields

A 100% key-to-key master does not mean every entity field resolves:

| Entity | Field | Resolved | Total | Missing |
|---|---|---:|---:|---:|
| Hero | Name/Description | 22 | 22 | 0 |
| Monster | Name/Description | 47 | 59 | 12 |
| Skill | Name/Description | 178 | 278 | 100 (70 field absent, 30 key absent) |
| Equip | StringID | 54 | 54 | 0 |
| Goods | StringID/StringDesID | 125 | 128 | 3 |
| Res | DesStringID | 6 | 6 | 0 |
| Recipe | StringID/DesStringID | 42 | 42 | 0 |
| SubCard | Name/Description | 20 | 20 | 0 |
| Stage | StageName/StageDescription | 81 | 108 | 27 |
| Buff | Name/Des | 8 | 8 | 0 |

**Gate:** resolve per field; display an explicit missing state when a key is absent.

---

## 5. Vietnamese XLIFF integrity

### 5.1 Structure

| Metric | Value |
|---|---:|
| XLIFF units | 13,229 |
| Raw `resname` values | 12,986 |
| Quoted `resname` values | 8,904 |
| Unique normalized keys | 12,982 |
| TextMap keys matched | 10,392 normalized keys / 10,396 units |
| Extra keys not in TextMap | 2,590 |
| Duplicate normalized keys | 171 (247 extra units) |
| Conflicting TextMap keys | 4 |

All 2,590 extra keys follow the pattern `<row-number>.<field>` (for example `0.Comment`, `1.HeroId`, `2.Atk`). They are table-row context keys, not TextMap localization keys.

### 5.2 Translation states

| State | Units |
|---|---:|
| `needs-translation` | 11,859 |
| `translated` | 1,353 |
| `final` | 17 |
| Targets identical to Chinese source | 12,042 |
| Empty targets | 0 |

### 5.3 Usable coverage

| Metric | Value |
|---|---:|
| TextMap keys with a usable non-identical VI target | **1,168 of 10,392** |
| TextMap keys with no usable target | **9,224** |
| Non-identical targets in `translated` state | 1,155 |
| Non-identical targets in `final` state | 17 |

### 5.4 Conflicts and mismatches

- Four TextMap keys have duplicate units with different Vietnamese targets:
  - `DesIgna_Attack_1`
  - `DesServal_Ultimate_1`
  - `NameIgna_Attack_1`
  - `NameServal_Ultimate_1`
- These coincide with the four Chinese whitespace-collision pairs. The XLIFF uses the non-space key and therefore cannot represent both Chinese variants.
- Four XLIFF source strings differ from the trimmed TextMap entry because the trimmed lookup loses the whitespace variant. Matching by exact raw key resolves this; trimming does not.

**Gate:** import XLIFF as **candidate translations** with `status = translated | needs-translation | conflict`, keyed by exact identifier. Never import the 2,590 context keys as TextMap keys. Never overwrite Chinese. Require human review for the four conflicts. A complete VI locale cannot be produced from this file alone.

---

## 6. Chinese item database integrity

### 6.1 Counts and shape

| Metric | Value |
|---|---:|
| Records | 382 |
| Unique IDs | 377 |
| Duplicate IDs | 5 |
| Types | 11 |
| Empty names | 0 |
| Empty descriptions | 26 |
| Names equal to `无` | 3 |

**Duplicate ID pairs:**

| ID | Record A | Record B |
|---:|---|---|
| 1001 | `防腐木` / `Resource` | `采集` / `Exp` |
| 1002 | `无` / `Resource` | `种植` / `Exp` |
| 1003 | `无` / `Resource` | `烹饪` / `Exp` |
| 1004 | `无` / `Resource` | `制造` / `Exp` |
| 1005 | `贝里` / `Resource` | `捕鱼` / `Exp` |

**Type distribution:** `Material` 141, `EquipName` 76, `Blueprintname` 39, `Resource` 36, `Expitem` 34, `SubCardName` 25, `Medic` 8, `Food` 8, `Useable` 7, `Exp` 5, `Box` 3.

### 6.2 Overlap with game tables

Compared against 10 item-adjacent tables: `Goods`, `Res`, `Equip`, `Recipe`, `SubCard`, `Box`, `EquipMaterial`, `SubCardMaterial`, `UnionGoods`, `ItemCompose`.

| Metric | Count |
|---|---:|
| Unique source IDs | 290 |
| Unique item-DB IDs | 377 |
| Shared unique IDs | 145 |
| Item-DB-only unique IDs | 232 |
| Source-only IDs | 145 |
| Item records with at least one source candidate | 150 |
| Exact Chinese name match among candidates | 131 |
| Candidate ID but no resolved source name | 19 |
| No source candidate | 232 |

**Interpretation:** the item database is broader than the game-table item representation. It may contain items not present in the supplied tables, and the tables contain records not present in it. This is not automatically an error, but it means the two sources must remain distinct and linked only by explicit, qualified IDs.

**Gate:** item identity is `(source_dataset, id, type)`; source-table identity is `(table, ID)`. Never join by bare `id`. Preserve 26 empty descriptions as empty, not “unknown text.”

### 6.3 `game_items.json` and `game_items_vi.json`

| Metric | Value |
|---|---|
| Records | 382 each |
| Row-aligned to Chinese item DB by ID + name | 382 / 382 |
| Empty English descriptions | 26 |
| Empty Vietnamese descriptions | 26 |
| Provenance | None |
| Authority | **Not authoritative** |

These files are useful as reference translations, but they are not listed source inputs. Do not present them as official EN/VI.

---

## 7. Image and asset integrity

| Metric | Value |
|---|---:|
| JPEG files found under `/sdcard/Download` | 100 |
| Confirmed ZeroERA promotional JPEGs | 2 |
| Unverified/unclassified JPEGs | 98 |
| JPEGs mapped to entity IDs | 0 |
| Verified assets in legacy media registry | 0 |
| Media slots registered | 428 |

**Confirmed JPEGs:**

| File | Size | Dimensions | SHA-256 |
|---|---:|---|---|
| `e318cf74614b2f97337a3637b91c1846.jpg` | 263,370 B | 1512×851 | `e318cf74614b2f97337a3637b91c18461a85bef03b7f890a8bfc5426ea87dc93` |
| `a8860542d09d54882bc3af3a927e55e0.jpg` | 253,550 B | 1512×851 | `a8860542d09d54882bc3af3a927e55e01085dc4302a0bc8512be99310d4cc865` |

Both are promotional banners containing Chinese text and multiple characters; they are not clean per-character PFP/splash assets. No Hero/SubCard/Monster/Equip/Item mapping exists.

Additional official-looking UI images exist (`kv.webp`, `bg.webp`, `home-bg.webp`, `bg-light.webp`, `icon_hexerei.webp`, `avatar_prop_*.png`, `ZeroERA_Transparent.png`), but they have no manifest and no ID mapping.

**Gate:** do not mark any media slot verified without `entity_id + slot + file hash + dimensions`. Keep placeholders explicit.

---

## 8. Legacy derived data integrity

The legacy build contains useful generated datasets, but they are not source and must be regenerated:

| Derived dataset | Counts | Status |
|---|---|---|
| Dossiers | 278 records (22 Hero, 59 Monster, 54 Equipment, 143 Item) | Generated, source-backed |
| Relationship graph | 4,787 nodes, 10,629 edges (10,147 confirmed, 482 candidate) | Generated; candidate edges need review |
| Story archive | 1,354 records | Generated from tables/TextMaps |
| Search index | 724 documents | Incomplete relative to 14,286 source records |
| Item index | 143 records | Narrower than the 382-item authoritative DB |
| Media registry | 298 records, 428 slots, 0 verified | Placeholder registry |

**Divergences:**

- Archive v2.33.0 and dist v2.35.2 Vietnamese TextMaps differ on **1,050 values**.
- Dist v2.35.2 has 24 derived files; archive v2.33.0 has 50.
- Archive `app.js` header says v2.31.0 while its package/server say v2.33.0.
- No import batch, audit event, or rollback history exists for game data.

Do not import legacy derived datasets as source truth. Recompute them from the named source files and store generator version + source hash.

---

## 9. Findings and required actions

| # | Severity | Finding | Required action |
|---:|---|---|---|
| 1 | **Critical** | XLIFF is not a complete VI locale (1,168 usable keys of 10,392) | Import as candidate; show missing/fallback states; require a canonical VI master decision |
| 2 | **Critical** | XLIFF contains 2,590 non-TextMap context keys | Quarantine by pattern; never create text keys from them |
| 3 | **High** | Chinese TextMap has 5 whitespace keys and 4 post-trim collisions with different text | Preserve raw keys; exact matching; report whitespace candidates |
| 4 | **High** | Item DB has 5 duplicate IDs across different types | Use `(id, type)` identity; never bare-ID joins |
| 5 | **High** | Item DB only overlaps 145 IDs with source tables | Keep separate catalogs; link only on exact qualified IDs |
| 6 | **High** | 232 item-DB records have no source-table candidate | Mark as `item-db-only`; do not invent source provenance |
| 7 | **High** | Images have no manifest or entity mapping | Placeholder only; no verified media |
| 8 | **Medium** | 5 empty source tables | Show explicit “empty in source” state |
| 9 | **Medium** | 12 Monster, 30 Skill key + 70 field, 3 Goods, 27 Stage labels unresolved | Per-field missing badges |
| 10 | **Medium** | No formal JSON Schema | Generate schema inventory; add Zod contracts |
| 11 | **Medium** | 26 item descriptions empty | Render empty, not fabricated text |
| 12 | **Medium** | Legacy derived data diverges across builds | Regenerate; never import as source |

---

## 10. Import gates for the new application

1. Copy source files into a read-only `data/source/` tree; hash them.
2. Parse game tables into raw records with `source_file`, `source_table`, `source_id`, `row_number`, `raw_json`, `source_sha256`.
3. Preserve raw Chinese TextMap keys; do not trim them in storage.
4. Build a separate `text_units` table keyed by exact `(key, locale)`.
5. Import XLIFF only for exact matches; status:
   - `final` / `translated` with non-identical target → `translated`
   - identical target or `needs-translation` → `untranslated`
   - duplicate conflicting target → `conflict`, excluded from default rendering
6. Reject or quarantine `^\d+\.` XLIFF keys.
7. Import the item DB as its own dataset with `(id, type)` identity.
8. Link item DB to source tables only through explicit candidate records with a `candidate` status.
9. Do not import any image without a manifest entry and hash.
10. Every normalized record must carry provenance; every missing field must be explicit.

---

## 11. Open decisions

1. Canonical Vietnamese master: XLIFF alone (1,168 usable keys), or approved legacy master (10,396 keys) as a supplemental source?
2. Should `ZeroERA_Items_Original_zh-Hans.json` be the primary item catalog, with source tables as related data?
3. Are the two promotional banners approved for use, or should all media remain placeholder-only?
4. Should unverified `game_items_vi.json` translations be shown as “reference only,” or excluded entirely?

Until these are answered, the application will use only named authoritative sources and will mark missing data explicitly.
