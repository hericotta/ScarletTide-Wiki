# ZEROERA Source Inventory

**Generated:** 2026-12-06
**Status:** Source discovery complete; no source file modified.
**Authoritative declaration:** User-provided mandatory inputs, 2026-12-06.

> All verification was read-only. ZIPs were opened/listed in place or extracted to the approved temp area. SHA-256 values were computed from the original files in `/sdcard/Download`.

---

## 1. Authoritative input verification

| # | Required input | Exact file found | Size | SHA-256 | Verification |
|---:|---|---|---:|---|---|
| 1 | 156 original JSON game tables | `ScarletTide-ZeroEra-GameTables.zip` | 471,064 B | `f121e9d0cf046c11df9843fb6e5915e1cd227d58555dbd9c3decc4c4ace9b5f7` | **VERIFIED** — ZIP valid; 156 JSON files; 14,286 records |
| 2 | Simplified Chinese TextMap | `StringCn_zh-Hans.textmap.json` | 1,032,416 B | `917b8a021a8de696d8d601b337ca663364df331b4c9f2debca015db96fecd0a2` | **VERIFIED** — valid JSON; 10,396 raw keys |
| 3 | Original Chinese item database | `ZeroERA_Items_Original_zh-Hans.json` | 61,618 B | `46904853496071f08cacfdfdd594b713ed1191da271e3a00fb9f114d6fe80a6b` | **VERIFIED** — valid JSON; 382 records, 377 unique IDs |
| 4 | Vietnamese localization source | `Thủy Triều Đỏ_ ZeroERA_vi.xliff` | 5,722,052 B | `0c8d9e0258869423e3d026616f33a20d6e6feb92a320319bb47e773c496a3aef` | **VERIFIED** — valid XLIFF 1.2; 13,229 units |
| 5 | Existing deployed website reference | `ZEROERA_CLOUDFLARE_PAGES_DIST_v30.zip` | 3,549,016 B | `7748d6ecee49dca8896cd0326d0f956f4fe6ce6fb8e8cc73b8a9fd01f149cfd9` | **VERIFIED** — valid ZIP; 156 tables; static build |
| 6 | Original JPEG assets | No single named archive/manifest | — | — | **PARTIAL / UNVERIFIED** — 100 JPEGs found; 2 confirmed ZeroERA promotional banners; no entity mapping |

**Result:** Five of the six required inputs are explicitly named and fully verified. The JPEG asset category exists on disk but has no package name, manifest, or mapping. No required named dataset file is missing.

---

## 2. Exact locations

| Item | Path |
|---|---|
| Primary download folder | `/sdcard/Download` |
| Equivalent path | `/storage/emulated/0/Download` |
| Project workspace | `/data/data/com.termux/files/home/ScarletTide-Wiki` |
| Audit temp extraction | `/data/data/com.termux/files/usr/tmp/opencode/phase0` |

The two download paths resolve to the same storage.

---

## 3. Source package details

### 3.1 `ScarletTide-ZeroEra-GameTables.zip`

- **Contents:** `ScarletTide-ZeroEra-GameTables/` with 156 `.json` files.
- **Root shape:** every table is a JSON array.
- **Records:** 14,286.
- **Empty tables:** 5 — `Activity`, `Blueprint`, `EquipLevelUP`, `SkinVoice`, `VoiceFestival`.
- **Tables without a candidate ID field:** the same 5 empty tables.
- **Duplicate IDs within a table:** 0.
- **Malformed JSON:** 0.
- **Matches the legacy `MANIFEST.json` hash:** yes.
- **Schema inventory:** `docs/SOURCE_TABLE_SCHEMA_INVENTORY.md` and `docs/source-table-inventory.json`.

### 3.2 `StringCn_zh-Hans.textmap.json`

- **Shape:** flat JSON object, key → Simplified Chinese string.
- **Raw keys:** 10,396.
- **Keys with leading/trailing whitespace:** 5.
- **Keys that collide after whitespace trimming:** 4.
  - `DesIgna_Attack_1` / `DesIgna_Attack_1 `
  - `DesServal_Ultimate_1` / `DesServal_Ultimate_1 `
  - `NameIgna_Attack_1` / `NameIgna_Attack_1 `
  - `NameServal_Ultimate_1` / `NameServal_Ultimate_1 `
- The colliding pairs contain **different Chinese text**. Trimming keys would silently merge distinct records. Preserve raw keys exactly.

### 3.3 `ZeroERA_Items_Original_zh-Hans.json`

- **Shape:** JSON array of objects with `id`, `name`, `description`, `type`.
- **Records:** 382.
- **Unique IDs:** 377.
- **Duplicate IDs:** 5 — `1001`, `1002`, `1003`, `1004`, `1005`.
- **Why duplicates exist:** each ID is used by two different item types (e.g. `Resource` and `Exp`). A single `id` is not a valid key.
- **Types:** `Material` (141), `EquipName` (76), `Blueprintname` (39), `Resource` (36), `Expitem` (34), `SubCardName` (25), `Medic` (8), `Food` (8), `Useable` (7), `Exp` (5), `Box` (3).
- **Empty descriptions:** 26 of 382.
- **Names equal to `无`:** 3.
- **Not listed in the legacy `MANIFEST.json`.** It is accepted as authoritative by user declaration, but it has no package-level checksum outside this audit.
- **Overlap with game tables:** see `docs/DATA_INTEGRITY_REPORT.md` §5.

### 3.4 `Thủy Triều Đỏ_ ZeroERA_vi.xliff`

- **Format:** XLIFF 1.2, Crowdin export, source `zh-CN`, target `vi`.
- **Units:** 13,229.
- **Raw `resname` values:** 12,986.
- **Quoted `resname` values:** 8,904.
- **Unique normalized keys:** 12,982.
- **Matched to Chinese TextMap:** 10,392 normalized keys; 10,396 unit matches.
- **Extra keys not in TextMap:** 2,590, all of the form `<row-number>.<field>` (e.g. `0.Comment`, `1.HeroId`).
- **Duplicate normalized keys:** 171, producing 247 extra units.
- **Conflicting duplicate keys (TextMap keys):** 4.
- **States:** `needs-translation` 11,859; `translated` 1,353; `final` 17.
- **Targets identical to source:** 12,042.
- **Keys with a usable non-identical Vietnamese target:** 1,168 of 10,392.
- **Keys with no usable target:** 9,224.
- **Implemented direct import after safety checks:** 1,164 keys (conflicting and source-mismatched duplicate keys are excluded).

**This file is not a complete Vietnamese master.** It is the primary translation source, but it is imported as a layered candidate source rather than a full replacement for Chinese. See `docs/TRANSLATION_POLICY.md` for the implemented Crowdin → secondary → exact-reuse → Chinese fallback policy.

Secondary item translations are copied to `data/secondary/` and verified separately. They are used only where Crowdin is missing.

### 3.5 `ZEROERA_CLOUDFLARE_PAGES_DIST_v30.zip`

- **Contents:** `index.html`, `app.js`, `styles.css`, `_headers`, `data/`.
- **Tables:** 156; 14,286 records.
- **Derived datasets:** 24.
- **Version:** v2.35.2 UI.
- **API:** none. It is a static deployment.
- **Loose-file hashes:** `ZEROERA_app_js_v30`, `ZEROERA_index_html_v30`, and `ZEROERA_styles_css_v30` are byte-identical to the files inside this ZIP.
- **Use:** reference for UI/IA and rendered output. Not the canonical data source.

### 3.6 JPEG assets

- **JPEG files under `/sdcard/Download` (max depth 3):** 100.
- **Confirmed ZeroERA promotional JPEGs:** 2.
  - `e318cf74614b2f97337a3637b91c1846.jpg` — 263,370 B — 1512×851 — `e318cf74614b2f97337a3637b91c18461a85bef03b7f890a8bfc5426ea87dc93`
  - `a8860542d09d54882bc3af3a927e55e0.jpg` — 253,550 B — 1512×851 — `a8860542d09d54882bc3af3a927e55e01085dc4302a0bc8512be99310d4cc865`
- Both are gacha/character promotional banners with the ZeroERA logo and Chinese banner text. They are not clean PFP/splash assets and are not mapped to Hero IDs.
- **Remaining 98 JPEGs:** not verified as game assets. Visual sampling found personal photos, memes, screenshots, and unrelated images. They must not be imported as game media.
- **Official-looking non-JPEG UI/art files present but unmanifested:**
  - `kv.webp` — 663,478 B — 3360×1365 — official key visual.
  - `bg.webp` — 22,968 B — 3840×1890 — light key visual.
  - `home-bg.webp` / `bg-light.webp` — 1080×2160 dark patterned backgrounds.
  - `icon_hexerei.webp` — 628 B — 64×64 icon.
  - `avatar_prop_*.png` — 36×36 UI icon set (multiple IDs).
  - `ZeroERA_Transparent.png` — 84,904 B — 882×450 logo/wordmark.
- **No asset manifest, no license/attribution record, and no ID/slot mapping exist.** The legacy media registry still reports `verifiedAssets: 0`.

---

## 4. Supporting files found but not authoritative

These are useful for comparison or UI reference, but must not be treated as source data.

| File | Status | Reason |
|---|---|---|
| `game_items.json` | Derived/reference | 382 rows aligned to the Chinese item DB; adds `name_en` / `description_en`; no provenance |
| `game_items_vi.json` | Derived/reference | 382 rows aligned; adds `name_vi` / `description_vi`; no XLIFF/key provenance |
| `game_items-1.json` … `game_items-4.json` | Duplicates | Byte-identical to `game_items.json` |
| `StringCn_zh-Hans.textmap-1.json`, `-2.json` | Duplicates | Byte-identical to the Chinese TextMap |
| `ZEROERA_ARCHIVE_v2.33.0.zip` | Legacy full build | Useful for docs, tools, old server, 50 derived datasets |
| Other Cloudflare ZIP variants | Legacy builds | Different hashes; not canonical |
| `ZEROERA_ARCHIVE` derived JSON | Generated | Not source; regenerate from tables/TextMaps |
| `Thủy Triều Đỏ_ ZeroERA - Crowdin translation.mht` | Reference only | Not the XLIFF source |
| `Scarlet Tide_ ZeroERA _ Official Website.mht` | Reference only | Website snapshot |
| `Scarlet Tide_ ... Preview Special.mp4` | Reference only | Video, not game data |

---

## 5. Source-of-truth policy derived from discovery

1. **Game tables:** `ScarletTide-ZeroEra-GameTables.zip` is the canonical record source.
2. **Chinese text:** `StringCn_zh-Hans.textmap.json` is canonical and read-only.
3. **Chinese item database:** `ZeroERA_Items_Original_zh-Hans.json` is an authoritative **separate** dataset. It is not a replacement for `Goods`/`Res`/`Equip` and must not be joined by bare `id` alone.
4. **Vietnamese:** the XLIFF is authoritative as a **translation contribution source**, but it is incomplete and contains conflicts. It cannot by itself supply a complete VI locale. A canonical merged VI master must be chosen separately (legacy archive v2.33.0 vs dist v2.35.2 differ on 1,050 values).
5. **Static build:** `DIST_v30` is a UI/reference artifact, not a data authority.
6. **Images:** only files with a recorded source hash, dimensions, and explicit entity/slot mapping may be marked verified. At present that set is empty.

---

## 6. Missing or unverifiable inputs

| Item | Status | Exact issue |
|---|---|---|
| Named JPEG asset package | **Not supplied** | No filename, archive, manifest, or folder name was provided. Only loose JPEGs exist. |
| Entity mapping for images | **Missing** | No `Hero ID → PFP/splash`, `Monster ID → icon`, etc. |
| English TextMap | **Missing** | No official English localization file. |
| Canonical Vietnamese master | **Ambiguous** | Archive v2.33.0 and dist v2.35.2 differ on 1,050 values. |
| Per-table JSON Schemas | **Missing** | Tables can be inventoried but have no formal contracts. |
| Asset license/attribution | **Missing** | No rights metadata for images. |

No named dataset was silently substituted. No data was fabricated to fill these gaps.

---

## 7. Related documents

- `docs/PHASE_0_AUDIT.md` — full Phase 0 audit
- `docs/SOURCE_TABLE_SCHEMA_INVENTORY.md` — human-readable 156-table schema inventory
- `docs/source-table-inventory.json` — machine-readable 156-table inventory
- `docs/DATA_INTEGRITY_REPORT.md` — findings, conflicts, duplicates, and import gates
