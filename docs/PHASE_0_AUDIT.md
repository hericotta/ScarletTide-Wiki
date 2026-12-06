# Phase 0 Audit — ScarletTide Wiki / ZeroERA Database

> Historical audit snapshot. The project has since moved through Phase 1 and Phase 2; see `README.md`, `PROGRESS.md`, and `docs/TRANSLATION_POLICY.md` for the current state.

**Status:** COMPLETE (historical).
**Audit date:** 2026-12-06
**Workspace:** `/data/data/com.termux/files/home/ScarletTide-Wiki`
**Auditor:** local coding agent (read-only inspection)

> Phase 0 was an audit only. No source dataset, existing build, or archive was deleted, overwritten, or merged. ZIPs were extracted to the approved temp area solely for inspection. The original files remain in `/sdcard/Download`.

---

## 1. Executive summary

### Current state

- The intended project folder `/data/data/com.termux/files/home/ScarletTide-Wiki` is **empty**: no Git repository, no `package.json`, no source files, no data.
- A **functional legacy application** exists outside the project folder, in `/sdcard/Download`. It is a vanilla-JavaScript single-page app (`index.html` + `app.js` + `styles.css`) with a Python standard-library server and SQLite only for user-generated localization data.
- The game data itself is substantial and usable: **156 source tables, 14,286 records**, a **10,396-key Simplified Chinese TextMap**, a matching **10,396-key Vietnamese master**, 278 record dossiers, a 4,787-node relationship graph, and 1,354 story/narrative records.
- The project is **not** a SvelteKit / Svelte 5 / TypeScript / Tailwind project. It must be rebuilt on the requested stack while reusing the verified data and, where appropriate, the legacy information architecture and derived datasets.
- There is **no normalized game database**. Game data is loaded from JSON at runtime; SQLite stores only favorites, notes, contributions, translation revisions, revision events, and terminology.
- There is **no import pipeline** with schema validation, duplicate detection, import logs, audit history, and rollback for game data. The existing “JSON import” stores a file in browser `localStorage` for preview only; it is not merged into the dataset.
- **English is not localized.** There is no English TextMap. The legacy app has an EN proposal workflow based on Chinese source text, but no approved English data.
- **Media is absent.** The media registry defines 428 slots, but the packages contain **0 verified image or animation files**. Placeholders are explicitly not assets.

### Verdict

| Question | Answer |
|---|---|
| Is there an existing functional application? | **Yes** — the legacy v2.33.0 local app and v2.35.2 static build both run. |
| Is it the requested SvelteKit project? | **No.** It is static HTML/JS + Python. |
| Is the game data usable? | **Yes**, with source-governance caveats. |
| Can Phase 1 start immediately? | Only after source-of-truth and deployment decisions are approved. |
| Is the dataset complete? | **No.** Five empty tables, missing enemy/skill/stage names, no weapons table, no media, no EN. |

### Recommended direction

1. Treat the provided game tables and Simplified Chinese TextMap as **immutable source records**.
2. Pick one Vietnamese master as canonical before import (archive v2.33.0 master vs dist v2.35.2 updated textmap — see §4.3).
3. Build a SvelteKit 5 + TypeScript + Tailwind app with a normalized SQLite read model and a raw-record archive.
4. Import through a staging pipeline with schema checks, duplicate detection, checksums, import logs, audit events, and rollback.
5. Never infer missing values. Render explicit `missing` / `unverified` / `candidate` states.
6. Keep English as a human-reviewed proposal workflow until an official EN source exists.

---

## 2. Project overview

### 2.1 Objective

A responsive, dark, database-first wiki for **Thủy Triều Đỏ: ZeroERA**, inspired by nanoka.cc’s browsing experience, covering:

1. Home dashboard
2. Characters and character details
3. Skills and combat data
4. Weapons and equipment
5. Items and materials
6. Enemies and drops
7. Buffs and effects
8. Recipes and crafting
9. Story and lore
10. Global search and filters
11. Admin CMS and localization management

### 2.2 Physical locations found

| Location | Contents | State |
|---|---|---|
| `/data/data/com.termux/files/home/ScarletTide-Wiki` | Intended project folder | **Empty** (0 files) |
| `/sdcard/Download` | Source datasets, legacy builds, translations, media candidates | Populated |
| `/storage/emulated/0/Download` | Same storage as `/sdcard/Download` | Populated |
| `/data/data/com.termux/files/usr/tmp/opencode/phase0` | Read-only extraction used for this audit | Temporary |

No Git repository exists in either the empty project folder or the extracted legacy builds.

### 2.3 Legacy release families found

All of the following are distinct files with distinct SHA-256 hashes unless noted.

| Artifact | Version | Size | Role |
|---|---:|---:|---|
| `ZEROERA_ARCHIVE_v2.33.0.zip` | 2.33.0 | 5.49 MB | Full local app + Python API + docs + tools + 156 tables |
| `ZEROERA_CLOUDFLARE_PAGES_DIST_v30.zip` | 2.35.2 UI | 3.55 MB | Deployable static build, no Python API |
| `ZEROERA_CLOUDFLARE_PAGES_ANDROID_v2.35.2_VI_STATIC_INTEGRATION_v29.zip` | 2.35.2 | 6.05 MB | Newer VI static integration variant |
| `ZEROERA_CLOUDFLARE_PAGES_ANDROID_v2.35.2_VI_Crowdin_sync_v12.zip` | 2.35.2 | 4.87 MB | Crowdin-sync variant |
| `ZEROERA_CLOUDFLARE_PAGES_ANDROID_v2.35.0/2.35.1/2.35.2` | 2.35.x | 4.8–5.0 MB | Intermediate deploys |
| `ZEROERA_styles_css_v30`, `ZEROERA_app_js_v30`, `ZEROERA_index_html_v30` | 2.35.2 | 0.3 MB / 0.14 MB / 7 KB | Loose files; byte-identical to `DIST_v30` |
| `ScarletTide-ZeroEra-GameTables.zip` | source | 471 KB | 156 original game tables |
| `StringCn_zh-Hans.textmap.json` | source | 1.03 MB | 10,396 Chinese keys |
| `Thủy Triều Đỏ_ ZeroERA_vi.xliff` | Crowdin export | 5.72 MB | 13,229 translation units |

`ZEROERA_ARCHIVE_v2.33.0` is the most complete **local** workspace. `DIST_v30` is the newest **UI**. They are not the same build and do not contain identical Vietnamese data.

### 2.4 Is the legacy project functional?

**Yes.** In a temp copy:

- `GET /api/health` returned `{"ok":true,"service":"zeroera-local-api","version":"2.33.0","storage":"sqlite","tables":156,...}`.
- `GET /api/catalog` returned 156 tables with per-table record counts.
- `GET /api/table?name=Hero&limit=1` returned a Hero record.
- `GET /` returned HTTP 200 and the 6,731-byte `index.html`.
- The app uses hash routing and fetches JSON directly.

The legacy suite was **not fully executed** because two release tests hardcode `/mnt/data` paths that do not exist on this device. See §7.12.

---

## 3. Existing architecture

### 3.1 Application shape

```
Legacy local build (v2.33.0)
├── index.html            6.7 KB, 31 navigation entries, hash-route SPA
├── app.js              299.3 KB, single-file vanilla JS
├── styles.css          134.0 KB, hand-written dark responsive UI
├── server.py            45.1 KB, Python stdlib HTTP server + SQLite API
├── data/
│   ├── ScarletTide-ZeroEra-GameTables/   156 JSON files (6.1 MB)
│   ├── textmaps/                         zh-Hans + vi master (2.5 MB)
│   ├── derived/                          50 generated datasets (47 MB)
│   ├── database_catalog.json             156-table catalog
│   ├── table-manifest.json               table name index
│   ├── Vietnamese_Glossary.json          1,569 terms
│   └── Translation_*.json                conflicts, duplicates, QA, merge audit
├── docs/                                 147 Markdown/JSON design and release docs
├── tools/                                30+ Python builders, importers, tests
└── user_data/                            created at runtime; SQLite user DB
```

### 3.2 Frontend

- **No framework, no bundler, no TypeScript.** One global IIFE-style `app.js`.
- Hash routing (`#characters/3001`, `#characters/3001?tab=stats`, etc.).
- 31 registered navigation pages, including database browsers, dossiers, relationship explorer, localization workspace, translation review, terminology manager, and asset intake.
- Data fetched lazily from `./data/...` with in-flight request caching.
- Vietnamese-first UI. Language handling supports `vi` and `zh`; English mostly falls back to raw fields or the proposal workflow.
- Search uses a precomputed 724-document index plus TextMap entries, with syntax filters such as `id:`, `name:`, `key:`, `table:`, `lang:vi:`.
- Details use tab routes and shareable entity URLs.

### 3.3 Backend

- Python `ThreadingHTTPServer`, standard library only.
- Serves static files and a JSON API:
  - `/api/health`, `/api/catalog`, `/api/table`
  - `/api/favorites`, `/api/notes`, `/api/contributions`
  - `/api/translations`, `/api/translations/review`, `/api/translations/export`
  - `/api/terminology`, batch validate/batch/review/export
- Writes only user-generated data to SQLite. It does **not** serve normalized game entities from SQLite.

### 3.4 Database tables that exist

| Table | Purpose | Game data? |
|---|---|---|
| `favorites` | Saved records | No |
| `notes` | Per-record notes | No |
| `contributions` | User-submitted corrections/proposals | No |
| `translation_revisions` | Translation drafts/approved revisions | No (localization only) |
| `translation_revision_events` | Append-only revision audit | No (localization only) |
| `terminology_terms` | Proposed/reviewed/approved glossary terms | No (localization only) |

There are **no** tables for heroes, skills, equipment, items, enemies, drops, buffs, recipes, story, relations, imports, media, or schema versions.

### 3.5 Deployment

- `DIST_v30` is a pure static Cloudflare Pages-style build with `_headers` security/cache rules.
- It has **no API**, so localization review, favorites, notes, and terminology features that call `/api/*` cannot work in the static deploy.
- No CI configuration, no lockfile, no `package.json`, and no standard test runner were found.

### 3.6 Requested stack vs actual stack

| Requirement | Existing | Needed |
|---|---|---|
| SvelteKit | None | New scaffold |
| Svelte 5 | None | New components |
| TypeScript | None (plain JS) | Full typing |
| Tailwind CSS | None (134 KB custom CSS) | Tailwind + design tokens |
| Responsive dark UI | Yes, custom CSS | Rebuild |
| Node 24.23.0 | Available | Use for tooling |
| npm 12.2.3 | Available | Package manager |
| pnpm / yarn / bun | Not installed | Not required |
| Python 3 | Available | Legacy tooling only |
| `zip` CLI | Not installed | Use JS ZIP library or `unzip` read path |
| `unzip` CLI | Installed | Available for audit/import fallback |
| Built-in `node:sqlite` | Verified working | Recommended local DB driver |
| SQLite FTS5 | Verified working through `node:sqlite` | Recommended search backend |

---

## 4. Data inventory

### 4.1 Source game tables

| Metric | Value |
|---|---:|
| Table files | 156 |
| Total records | 14,286 |
| Empty tables | 5 |
| Tables with detected `ID` / `id` / `uid` | 151 |
| Tables without any candidate key | 5 (all empty) |
| Duplicate IDs inside a table | 0 |
| Malformed JSON files | 0 |
| Source ZIP SHA-256 | `f121e9d0cf046c11df9843fb6e5915e1cd227d58555dbd9c3decc4c4ace9b5f7` |
| Source ZIP hash matches `MANIFEST.json` | Yes |

**Empty tables:** `Activity`, `Blueprint`, `EquipLevelUP`, `SkinVoice`, `VoiceFestival`.

**Largest tables:** `MonsterLevel` (2,258), `HeroLevel` (2,200), `SubCardLevel` (1,600), `MonsterGrowth` (683), `TachieAdjust` (638), `Voice` (531), `HobbyDialogue` (485), `HeroTalentLevel` (312), `SubCardTalentLevel` (310), `HeroTalentNode` (308), `DropPool` (306), `Skill` (278).

**Core entity counts:**

| Entity | Table | Records |
|---|---|---:|
| Characters | `Hero` | 22 |
| Character levels | `HeroLevel` | 2,200 |
| Subcards | `SubCard` | 20 |
| Skills | `Skill` | 278 |
| Equipment | `Equip` | 54 |
| Items / goods | `Goods` | 128 |
| Resources | `Res` | 6 |
| Enemies | `Monster` | 59 |
| Enemy levels | `MonsterLevel` | 2,258 |
| Buffs | `Buff` | 8 |
| Recipes | `Recipe` | 42 |
| Item composition | `ItemCompose` | 30 |
| Drops | `Drop` | 168 |
| Drop pools | `DropPool` | 306 |
| Stages | `Stage` | 108 |
| Combat units | `Unit` | 78 |

**Important schema finding:** there is **no `Item` table** and **no `Weapon` table**. Items are assembled from `Goods`, `Res`, `EquipMaterial`, `SubCardMaterial`, `UnionGoods`, `Recipe`, `ItemCompose`, `Drop`, `DropPool`, `Box`, and related tables. Weapons are not represented as a separate source table; equipment has positions 8–13 and three suits.

### 4.2 TextMaps and localization

| Artifact | Entries | Notes |
|---|---:|---|
| `StringCn_zh-Hans.textmap.json` | 10,396 | Canonical Simplified Chinese source |
| `StringVi_Master.json` (archive v2.33.0) | 10,396 | Master v10, 100% key coverage |
| `StringVi_Master.json` (dist v2.35.2) | 10,396 | **1,050 values differ** from archive |
| `Thủy Triều Đỏ_ ZeroERA_vi.xliff` | 13,229 units | Crowdin export; 12,986 unique `resname` |
| `Vietnamese_Glossary.json` | 1,569 terms | Editorial glossary; statuses include Provisional |
| `Translation_Conflicts.json` | 1,127 entries | Conflicting Vietnamese renderings |
| `Translation_Duplicate_Registry.json` | 1,477 entries | Duplicate translation registry |
| `Translation_QA_Issues.json` | 0 issues reported | Structural checks passed |
| `Translation_Merge_Audit.json` | 100% coverage | 9/9 checks passed |

**XLIFF quality:**

- `needs-translation`: **11,859**
- `translated`: **1,353**
- `final`: **17**
- Targets identical to source text: **12,042**
- Empty targets: **0**

The XLIFF is therefore **not** a complete Vietnamese master. It is a partial Crowdin working export. It must not replace the merged master automatically.

### 4.3 Vietnamese source-of-truth conflict

The archive v2.33.0 and dist v2.35.2 both contain 10,396 Vietnamese keys with no missing keys, but **1,050 translations differ**. Example:

| Key | Archive v2.33.0 | Dist v2.35.2 |
|---|---|---|
| `4StarProbability` | `Chiếm 50% tỷ lệ xuất hiện vật phẩm 4 sao` | `Chiếm 50% tỷ lệ ra vật phẩm 4 sao` |
| `AbyssBuffDes.90001` | `Trong trận chiến này, toàn bộ phe ta tăng 5% Tấn công.` | `Trong trận này, Tấn Công của toàn đội tăng 5%` |

Both are labeled as Vietnamese master data by their respective builds. Choosing one is a **blocking decision** before any import. The newer dist textmap is likely the later editorial pass, but this cannot be assumed without the user’s confirmation.

### 4.4 Field-level localization coverage

A 100% TextMap key count does **not** mean every entity field resolves. Measured against the 10,396-key Vietnamese master:

| Entity | Field | Resolved VI | Resolved ZH | Total | Gap |
|---|---|---:|---:|---:|---|
| Hero | `Name` / `Description` | 22 / 22 | 22 / 22 | 22 | 0 |
| Monster | `Name` / `Description` | 47 / 47 | 47 / 47 | 59 | **12 name keys missing** |
| Skill | `Name` / `Description` | 178 / 178 | 178 / 178 | 278 | **70 field absent + 30 key missing** |
| Equip | `StringID` | 54 / 54 | 54 / 54 | 54 | 0 |
| Goods | `StringID` / `StringDesID` | 125 / 125 | 125 / 125 | 128 | **3 key missing** |
| Res | `DesStringID` | 6 / 6 | 6 / 6 | 6 | 0 |
| Recipe | `StringID` / `DesStringID` | 42 / 42 | 42 / 42 | 42 | 0 |
| SubCard | `Name` / `Description` | 20 / 20 | 20 / 20 | 20 | 0 |
| Stage | `StageName` / `StageDescription` | 81 / 81 | 81 / 81 | 108 | **27 key missing** |
| Buff | `Name` / `Des` | 8 / 8 | 8 / 8 | 8 | 0 |

Examples of unresolved keys:

- `Monstername.6000`, `Monstername.6001`, `Monstername.6002` — absent from both TextMaps.
- `NameChonglan_Attack_1`, `NameChonglan_Attack_2` — absent.
- `Material.390004`, `Craft.390101`, `Craft.390102` — absent.
- `StageName.200101`, `StageName.200102` — absent.

Additionally, source `Comment` fields are Chinese editorial notes and are not localized: 21/22 Heroes, 59/59 Monsters, 278/278 Skills, and 54/54 Equipment have CJK comments. These must be treated as internal source metadata, not public localized copy.

### 4.5 Derived datasets (archive v2.33.0)

| Dataset | Size | Counts |
|---|---:|---|
| `characters.json` | 3.25 MB | 4 keys; records array |
| `enemies.json` | 4.71 MB | records + source tables |
| `skills.json` | 490 KB | records + talent nodes/levels |
| `items_recipes.json` | 256 KB | items, recipes, drop tables |
| `item_index.json` | 399 KB | 143 records, 72 recipes, 168 drops, 306 pools, 7 containers |
| `crafting_database.json` | 129 KB | recipes, compose, goods, resources, life skills |
| `story_archive_v2.4.0.json` | 1.31 MB | 1,354 records |
| `search_index_v2.8.0.json` | 855 KB | 724 documents |
| `relationship_graph_v2.12.0.json` | 3.11 MB | 4,787 nodes, 10,629 edges |
| `data_integrity_audit_v2.12.0.json` | 60 KB | integrity report |
| `table_schema_v2.10.0.json` | 230 KB | descriptive field statistics |
| `media_registry_v2.33.0.json` | 265 KB | 298 records, 428 slots |
| Dossiers (`hero`, `monster`, `equipment`, `item`) | ~5.1 MB | 278 records total |
| `combat_mechanics_index_v2.14.0.json` | 7.0 MB | searchable mechanics index |
| `combat_data_audit_v2.7.0.json` | 3.25 MB | combat audit |
| `localization_completion_queue_v2.28.0.json` | 327 KB | field-level translation queue |
| `terminology_consistency_v2.3.0.json` | 98 KB | terminology conflicts |

**Story composition (1,354 records):**

- 531 character voice
- 485 hobby dialogue
- 108 story stages
- 83 story config
- 35 crew lines
- 26 main story summaries
- 24 touch lines
- 21 crew replies
- 10 letters
- 9 NPC voice
- 7 crew topics
- 6 moment posts
- 4 story chapters
- 3 chapter sheets
- 2 birthday replies

This is a dialogue/index archive, not a complete prose lore encyclopedia.

**Relationship graph (v2.12.0):**

- 4,787 nodes
- 10,629 edges
- 10,147 confirmed
- 482 candidate
- 31 declared relationship rules
- Candidate links are explicitly separated from confirmed links.

**Media registry (v2.33.0):**

| Metric | Count |
|---|---:|
| Dossier records covered | 298 |
| Media slots | 428 |
| Role-icon slots | 66 |
| `reference_only` assets | 234 |
| Missing source icon slots | 22 |
| Placeholder slots | 172 |
| Verified asset files | **0** |

No image, animation, or audio files exist in the packages’ `data/` directories. The only image found in Download is `ZeroERA_Transparent.png` (84.9 KB), which is not registered as verified game media.

### 4.6 External item datasets — unverified

Found in `/sdcard/Download`:

- `game_items.json` — 382 records, 377 unique IDs, 5 duplicate IDs
- `game_items_vi.json` — 382 records, 377 unique IDs, 5 duplicate IDs
- `ZeroERA_Items_Original_zh-Hans.json` — 382 records, 377 unique IDs, 5 duplicate IDs
- `game_items-1.json` … `game_items-4.json` — byte-identical copies of `game_items.json`

**Critical findings:**

- Only **122** of the 377 unique IDs overlap with the 263 IDs found in source item-related tables.
- **255 IDs are external-only** and cannot be traced to a provided source table.
- **141 source item IDs are absent** from the external dataset.
- Duplicate IDs such as `1001` represent different record types (`Resource` vs `Exp`), proving that a single `id` is not a valid identity key.
- The dataset has names and descriptions in Chinese, Vietnamese, and English, but no `source_table`, hash, or provenance metadata.

**Conclusion:** these 382-item files are **unverified**, not part of the source package, and must not be imported into the canonical database until provenance is supplied. They are useful only as a comparison artifact.

### 4.7 Hash and duplication findings

- `ScarletTide-ZeroEra-GameTables.zip` and the copy inside the archive match the `MANIFEST.json` SHA-256.
- `StringCn_zh-Hans.textmap.json`, `.textmap-1.json`, and `.textmap-2.json` are byte-identical (SHA-256 `917b8a02...`).
- `game_items.json` and `game_items-1..4.json` are byte-identical.
- `ZEROERA_app_js_v30`, `ZEROERA_index_html_v30`, and `ZEROERA_styles_css_v30` are byte-identical to the files inside `ZEROERA_CLOUDFLARE_PAGES_DIST_v30.zip`.
- The eight Cloudflare ZIP variants have different hashes and should not be treated as interchangeable.

---

## 5. Database schema assessment

### 5.1 Physical data model

There is **no relational model for game data**. The source of truth is 156 JSON arrays. Derived datasets are precomputed JSON documents. SQLite is only a user-data sidecar.

### 5.2 Identity model

| Finding | Detail |
|---|---|
| Primary key field | Non-empty tables use `ID` consistently |
| No-key tables | 5 empty tables |
| Cross-table ID collisions | Expected and frequent; IDs are table-scoped |
| Item identity | Composite `SourceTable + ID` is required |
| External item identity | Invalid as-is: 5 duplicate `id` values with different types |
| Localization identity | `TextMap key`, not record ID |
| Relationship identity | Table-qualified record key, e.g. `Hero:3001` |

**Recommendation:** preserve every original ID in a `source_id` column, but never use it as a global key. Use an internal `record_key = source_table + ':' + source_id` (and `SourceTable:ID` for items).

### 5.3 Relationships

- Relationships live in JSON arrays and matching fields, not foreign keys.
- The legacy project built 31 explicit rules and a graph with 10,629 edges.
- 482 edges are candidates, not confirmed facts.
- Some joins are convention-based, explicitly marked as candidates in the legacy docs.
- Some source references are unresolved because enum semantics (`Type`, `SourceType`, etc.) are not verified.

This is a good foundation, but the graph is a **derived artifact**, not a schema constraint. The new system should import the raw fields and regenerate relations with an auditable rule set.

### 5.4 Schema quality problems

1. **No JSON Schema or runtime validation.** Tables are heterogeneous; there is no contract per table.
2. **No constraints.** No required fields, no enums, no min/max, no referential integrity.
3. **No versioning of source tables.** `MANIFEST.json` hashes exist, but there is no per-table version record or diff history.
4. **No import provenance.** No record-level `source_file`, `source_hash`, `import_batch`, or `row_number`.
5. **Field naming inconsistencies:** `ID` vs `Id` vs `id`; typo `MosterHeadIcon`; numeric enums with unverified semantics.
6. **Mixed content types:** localized keys (`Name`, `Description`) vs inline Chinese (`Comment`), raw numbers, arrays of objects, and arrays of IDs.
7. **Duplicate concepts across tables:** `Recipe` vs `ItemCompose`; item identity spread over many tables.
8. **Derived data duplication:** 47 MB of derived JSON versus 6 MB of source tables; several versions of the same registry coexist.
9. **No rollback model.** Only a transaction rollback in `server.py`; no dataset snapshot/restore.

### 5.5 Localization model assessment

The TextMap model is sound: stable key → Chinese source → Vietnamese target. But:

- The UI and data use the key as a display fallback in some paths (`tr(k)` returns the key if missing), which can leak machine keys into the UI.
- 100% key coverage hides field-level gaps (§4.4).
- XLIFF and master JSON disagree in shape and completeness.
- There is no official English source; EN must be a proposal layer.
- The glossary has 1,569 terms with provisional statuses and 1,127 recorded conflicts.

---

## 6. UI and routing assessment

### 6.1 Existing route/page inventory

The legacy app registers **31 navigation entries**:

| Group | Pages |
|---|---|
| Discovery | Home, Catalog, Characters, Profile Studio, Subcards, Profiles & Relationships, Skill Progression, Skills, Battle System, Combat Data Audit, SDeck / Red Tide, Mechanics, Equipment, Enemies, Items, Story |
| System | Assets, Data tables, Relationship Explorer, Record Dossiers, Combat Mechanics Index, JSON Import/Export, Favorites, History, Localization Workspace, Translation Completion Queue, Translation Review, Terminology Manager, Contributions, Blueprint, About |

Hash routes support shareable detail pages and tabs, e.g. `#characters/3001?tab=stats`.

### 6.2 Required module coverage

| Required module | Legacy coverage | Assessment |
|---|---|---|
| 1. Home dashboard | Yes | Category-first discovery UI; reusable IA |
| 2. Characters and details | Yes | 22 Heroes, dossiers, levels, talents, skins, media tabs |
| 3. Skills and combat data | Yes | 278 Skills, combat audit, mechanics index |
| 4. Weapons and equipment | Partial | 54 Equipment; **no weapon entity or weapon table** |
| 5. Items and materials | Yes | 143-item index from multiple source tables; no `Item` table |
| 6. Enemies and drops | Yes | 59 Monsters, 168 Drops, 306 Pools |
| 7. Buffs and effects | Partial | Only **8** Buff records |
| 8. Recipes and crafting | Yes | 42 Recipes + 30 ItemCompose |
| 9. Story and lore | Partial | 1,354 dialogue/index records; only 26 summaries |
| 10. Global search and filters | Yes | 724-doc index, syntax filters, scope filters |
| 11. Admin CMS + localization | Partial | Localization workspace/review/terminology exist; no CMS, auth, or import management |

### 6.3 UI strengths to preserve

- Strong database-first information architecture, close to the requested nanoka.cc inspiration.
- Clear separation of confirmed vs candidate relationships.
- Explicit “missing/placeholder” states rather than invented values.
- Shareable detail routes and tab state.
- Responsive dark visual system with a coherent identity.
- Pagination, grid/list views, field filters, and lazy data loading.

### 6.4 UI and routing gaps

- Vietnamese-only chrome; no real EN UI or locale switcher for content.
- No SSR; all routes are client-side hashes, which is weak for SEO and share previews.
- No route-level loading/error boundaries in a framework sense.
- No evidence of automated accessibility testing or keyboard QA.
- No evidence of mobile browser/WebView QA in the releases (README explicitly notes some QA unperformed).
- Static dist lacks the API required by admin/localization features.
- No CMS screens for creating/editing game records, managing imports, or rolling back.
- No image/media rendering because verified assets are absent.

---

## 7. Technical problems

### P0 — Blocking

**7.1 No SvelteKit project exists.**
The target folder is empty. Everything must be scaffolded: SvelteKit, Svelte 5, TypeScript, Tailwind, routing, data layer, tests, and CI. This is not a migration of an existing Svelte codebase.

**7.2 Vietnamese source-of-truth is ambiguous.**
Archive v2.33.0 and dist v2.35.2 each claim 10,396 Vietnamese keys but differ on 1,050 values. The XLIFF export is a third, incomplete source (11,859 needs-translation). Importing all three would create silent conflicts.

**7.3 No import pipeline, logs, or rollback for game data.**
There is no staging area, schema validation, duplicate-ID gate, checksum verification, import batch record, audit trail, or restore path. The legacy “import” only stores JSON in browser `localStorage` and previews it.

**7.4 No normalized read model.**
Game pages fetch raw JSON and join in the browser. This makes global search, filters, counts, and cross-entity queries fragile and slow as data grows. It also prevents server-side validation and admin editing.

**7.5 English does not exist.**
No English TextMap or approved English dataset. The legacy EN workflow is proposal-only. Any EN UI must explicitly mark machine/proposal content and never claim official localization.

### P1 — High

**7.6 Field-level localization gaps.**
Despite 100% key coverage: 12 Monster names, 30 Skill name keys plus 70 missing Skill name fields, 3 Goods keys, and 27 Stage keys do not resolve. The UI can show raw keys or Chinese fallbacks.

**7.7 No verified media.**
0 assets for 428 slots. The app cannot show real character/enemy/equipment art until media is supplied and validated. Placeholders must remain visually distinct from real art.

**7.8 Empty and thin data.**
Five tables are empty. Buffs have only 8 records. Story has only 26 summaries for 108 stages. The “lore” module risks looking complete while being sparse.

**7.9 No weapons data model.**
There is no weapon table or weapon field. Equipment is armor-like (positions 8–13, three suits). A “Weapons” module cannot be populated from the current source without a data-model decision.

**7.10 Identity and field inconsistency.**
Cross-table ID collisions, item composite identity, `ID`/`Id`/`id` variants, and the `MosterHeadIcon` spelling must be handled explicitly. A naive global ID index will corrupt links.

**7.11 Duplicated and divergent artifacts.**
Multiple full ZIPs, multiple Cloudflare variants, duplicate item datasets, duplicate textmaps, multiple media registry versions, and two app.js versions (v2.31 header in archive vs v2.35.2 in dist) create a serious “which file is canonical?” risk.

**7.12 Tests are not portable.**
`tools/test_release_v233.py` asserts `VERSION == 2.33.0` and compares against `/mnt/data/zeroera-archive-v2.32.0`; `tools/test_release_v227.py` uses `/mnt/data/work226/...`. There is no `package.json` script, CI workflow, or test runner. Browser QA was explicitly unperformed in several releases.

**7.13 Version labeling is inconsistent.**
- Archive `README.md` / `server.py` / `VERSION`: 2.33.0
- Archive `app.js` header: v2.31.0
- Dist `index.html` / `app.js`: v2.35.2
This makes runtime behavior hard to reason about.

### P2 — Medium

**7.14 Backend security is local-only.**
No authentication, roles, CSRF protection, or rate limiting. README explicitly warns not to expose it publicly. An admin CMS requires a real auth and authorization design.

**7.15 Static deploy cannot run admin features.**
The Cloudflare dist is static; `/api/*` calls fail there. Either deploy a server runtime or split read-only static content from a separate admin service.

**7.16 No formal schema contracts.**
No per-table JSON Schema, no generated TypeScript types, no validation at import or at render.

**7.17 No observability.**
No structured logs, import reports, error tracking, or data-quality dashboards.

**7.18 Android/Termux constraints.**
No `zip` CLI, no pnpm/yarn/bun, and native Node modules may be painful to build. Use pure-JS or built-in solutions where possible. `node:sqlite` and FTS5 were verified working.

---

## 8. Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Overwriting or “cleaning” source datasets | Medium | Critical | Copy sources into a read-only `data/source/` tree; hash and lock; never edit in place |
| Choosing the wrong Vietnamese master | High | High | Require explicit user decision; store the chosen source hash and diff report |
| Fabricating missing data to fill UI gaps | Medium | Critical | Render explicit `missing` / `unverified` states; block import of untraceable records |
| Importing the external 382-item dataset | Medium | High | Quarantine; require provenance; do not merge until approved |
| Scope explosion across 156 tables and 11 modules | High | High | Phase delivery; ship core entities first; raw table browser for the rest |
| Duplicate/conflicting IDs corrupt links | High | High | Composite keys; per-table namespaces; duplicate gate in importer |
| Media slots look filled with placeholders | Medium | Medium | Visual distinction; `verified_assets = 0` surfaced in UI |
| Static deploy breaks admin/localization | High | Medium | Choose Node server or split admin service; test deploy target early |
| Legal/IP or attribution issues for unofficial game data | Medium | Medium | Add attribution/source page; keep unofficial disclaimer; respect rights holder |
| Performance of large JSON and derived files | Medium | Medium | SQLite read model, FTS5, pagination, server-side projections |
| Termux native dependency failures | Medium | Medium | Prefer `node:sqlite`, pure-JS ZIP (`fflate`), no native build step |
| Translation conflicts silently overwrite approved text | Medium | High | Revision model with source hash, status, audit events, rollback |
| No EN source leads to machine translation presented as official | Medium | High | Label EN as proposal/unverified; human review gate |

---

## 9. Recommended architecture

### 9.1 Stack

- **SvelteKit + Svelte 5 + TypeScript**
- **Tailwind CSS** with CSS variables/design tokens for the dark theme
- **SQLite** via built-in `node:sqlite` for local/self-hosted deployment (verified working on this device)
- **FTS5** for search (verified working)
- **Zod** (or Valibot) for import and API schemas
- **fflate** or server-side `unzip` for ZIP reading (pure JS preferred; `zip` CLI is absent)
- **Vitest** for unit/integration tests and **Playwright** for browser flows (when environment permits)
- No unnecessary runtime dependencies; no ORM required initially

**Deployment decision:** `adapter-node` + SQLite is the lowest-risk path on Termux and supports admin. If Cloudflare Pages is mandatory, isolate persistence behind a repository interface and use D1 (SQLite-compatible) with a separate admin strategy. Do not ship the static dist with broken `/api/*` calls.

### 9.2 Repository layout

```
ScarletTide-Wiki/
├── data/
│   ├── source/                 # immutable originals + MANIFEST hashes
│   │   ├── game-tables/        # 156 JSON files
│   │   └── textmaps/           # zh-Hans, vi master (one canonical)
│   ├── imports/                # incoming JSON/ZIP, never auto-merged
│   ├── derived/                # generated indexes (regenerable)
│   └── media/                  # verified assets only
├── db/
│   ├── migrations/
│   └── app.sqlite3             # generated, gitignored
├── docs/
├── scripts/
│   ├── import.ts
│   ├── validate.ts
│   └── build-derived.ts
├── src/
│   ├── lib/
│   │   ├── components/
│   │   ├── data/               # types, schemas, repositories
│   │   ├── i18n/
│   │   └── server/             # db, auth, import, audit
│   └── routes/
│       ├── +layout.svelte
│       ├── +page.svelte
│       ├── characters/
│       ├── skills/
│       ├── equipment/
│       ├── items/
│       ├── enemies/
│       ├── buffs/
│       ├── recipes/
│       ├── story/
│       ├── search/
│       └── admin/
├── tests/
├── package.json
└── svelte.config.js
```

### 9.3 Data model

Use a **hybrid model**: raw records are preserved verbatim; normalized projections power the UI.

**Core tables**

| Table | Key columns | Purpose |
|---|---|---|
| `source_versions` | `id`, `label`, `manifest_hash`, `imported_at` | One row per imported source release |
| `source_files` | `id`, `version_id`, `table_name`, `path`, `sha256`, `record_count` | Per-file provenance |
| `source_records` | `id`, `version_id`, `table_name`, `source_id`, `record_key`, `raw_json`, `row_number` | Immutable raw record archive |
| `entities` | `record_key`, `kind`, `source_id`, `slug`, `name_key`, `summary_key`, `status` | Public entity index |
| `text_units` | `key`, `locale`, `text`, `source_hash`, `status`, `updated_at` | Localized strings |
| `text_keys` | `key`, `zh_text`, `first_seen_version` | Canonical TextMap keys |
| `relations` | `from_key`, `to_key`, `rule`, `status` (`confirmed`/`candidate`), `note` | Auditable relationship graph |
| `import_batches` | `id`, `version_id`, `mode`, `status`, `started_at`, `finished_at`, `operator` | Import log |
| `import_issues` | `batch_id`, `severity`, `table_name`, `source_id`, `code`, `detail` | Validation findings |
| `audit_events` | `id`, `actor`, `action`, `target`, `before_hash`, `after_hash`, `created_at` | Append-only audit trail |
| `media_assets` | `id`, `record_key`, `slot`, `path`, `sha256`, `width`, `height`, `status` | Verified media only |
| `media_slots` | `record_key`, `slot`, `display_ratio`, `status` | Registry/placeholder model |
| `users` / `sessions` | `id`, `role`, `password_hash`, `expires_at` | Admin auth (if admin is built) |

**Identity rules**

- `record_key = table_name + ':' + source_id`
- Item key may use `source_table + ':' + source_id` explicitly
- Localization key is independent of record key
- Never assume IDs are unique across tables

**Preservation rules**

- `source_records.raw_json` is written once and never mutated.
- Corrections are overlays/edits in separate tables with audit events.
- Every derived dataset records the source version hash and generator version.

### 9.4 Import pipeline

```
JSON/ZIP
  → intake manifest + SHA-256
  → archive to data/imports/<batch>/
  → parse and detect encoding/shape
  → per-table schema validation (Zod)
  → duplicate ID detection within table + composite-key collisions
  → referential audit (confirmed vs candidate)
  → staging tables
  → diff report (new / changed / removed / unresolved)
  → human approval
  → transaction commit to source_records + projections
  → audit events + import log
  → snapshot for rollback
```

Requirements:

- Support **raw JSON** and **ZIP** input.
- Support per-file and whole-archive imports.
- Validate against a schema registry, not a single global schema.
- Detect: duplicate IDs, empty IDs, unknown fields, type mismatches, encoding issues, missing TextMap keys, broken references, duplicate localization keys.
- Never overwrite an existing source version; create a new version.
- Rollback restores the previous version pointer and invalidates caches; it does not delete history.

### 9.5 Localization model

- `zh-Hans` is the canonical source; read-only.
- One canonical `vi` master; store its hash and import batch.
- `en` is a **proposal** locale: `status = proposed | reviewed | approved`.
- Every translation row stores `source_hash`; stale source text invalidates approval.
- No automatic merge of XLIFF, glossary, or external item translations.
- UI shows a clear badge for missing/unverified/approved content.

### 9.6 Search

- SQLite FTS5 over entity names, localized text, descriptions, IDs, and keys.
- Filters: kind, rarity, element, role, position, source table, locale.
- Search results must distinguish:
  - verified source record
  - candidate relation
  - missing/unverified localization
- Keep a precomputed index only if FTS5 is unavailable in a chosen deployment.

### 9.7 UI routes

Proposed routes:

```
/                         Home dashboard
/characters               Character catalog
/characters/[id]          Character detail (tabs: overview, stats, skills, talents, media, relations)
/skills                   Skill catalog
/skills/[id]              Skill detail
/equipment                Equipment catalog
/equipment/[id]           Equipment detail
/items                    Item catalog
/items/[id]               Item detail
/enemies                  Enemy catalog
/enemies/[id]             Enemy detail (stats, skills, drops, media)
/buffs                    Buff catalog
/buffs/[id]               Buff detail
/recipes                  Recipe/crafting catalog
/story                    Story index
/story/[id]               Story record
/search                   Global search
/admin                    Admin dashboard (auth)
/admin/imports            Import batches, diffs, logs, rollback
/admin/localization       Translation review and terminology
/admin/entities           CMS for verified overlays/records
/about                    Sources, attribution, disclaimers
```

Use SvelteKit server load functions for SEO and data access. Keep detail tabs in the URL.

### 9.8 Design system

- Reuse the legacy dark palette and condensed display typography as inspiration, not as code.
- Tailwind tokens: surface, panel, border, accent, danger, warning, success, muted.
- Components: `EntityCard`, `StatTable`, `SourceBadge`, `LocaleBadge`, `MissingValue`, `RelationChip`, `FilterBar`, `Pagination`, `MediaPlaceholder`, `DiffViewer`.
- Responsive breakpoints: mobile-first; sidebar collapses to a drawer.
- Accessibility: focus states, semantic tables, keyboard navigation, reduced-motion support.

---

## 10. Phased implementation roadmap

### Phase 0 — Audit (complete)

- Inspect repository, data, schemas, UI, tests, and build artifacts.
- Produce this report.
- **Exit gate:** user approves findings and source decisions.

### Phase 1 — Foundation and source registry

**Goal:** a runnable SvelteKit shell that can read immutable source data.

- Initialize Git and the SvelteKit 5 + TypeScript + Tailwind project.
- Add design tokens, layout, dark theme, navigation shell, and 404/error pages.
- Create `data/source/` and copy the approved source tables/TextMaps read-only.
- Record SHA-256 manifest; add a source-version registry.
- Define TypeScript types and per-table schema registry (start with core tables).
- Build a read-only catalog and raw-record browser.
- Add lint, format, typecheck, and Vitest.
- **Exit gate:** app builds; 156 tables parse; source hashes verified; no source mutation.

### Phase 2 — Normalized data core and import pipeline

**Goal:** trustworthy SQLite read model with audit and rollback.

- Create migrations and the raw archive (`source_records`).
- Implement JSON + ZIP intake, staging, validation, duplicate detection, and diff reports.
- Import the selected source version and canonical Vietnamese master.
- Generate `entities`, `text_units`, `relations`, and counts.
- Add import logs, audit events, and snapshot rollback.
- Add data-quality report: empty tables, missing keys, unresolved fields.
- **Exit gate:** repeatable import; zero duplicate IDs within tables; rollback verified.

### Phase 3 — Public core modules

**Goal:** the primary wiki experience.

- Home dashboard with category entries and featured records.
- Characters, skills, equipment, items, enemies, buffs, recipes, story.
- Detail pages with source-backed fields, localization badges, relations, and raw JSON access.
- Explicit missing/unverified states.
- Server-side pagination, filters, sorting.
- **Exit gate:** all required public modules navigable; counts match source; no fabricated values.

### Phase 4 — Search, i18n, and media readiness

**Goal:** discovery and localization quality.

- FTS5 global search with kind/table/locale filters.
- VI/ZH locale switch; EN proposal mode.
- Missing-translation UI and coverage dashboards.
- Media slot rendering with placeholders; verified-asset pipeline.
- Relationship explorer and cross-links.
- **Exit gate:** search results are explainable; locale fallbacks never masquerade as translations.

### Phase 5 — Admin CMS and localization management

**Goal:** safe editing and import operations.

- Authentication and roles (admin/editor/reviewer).
- CRUD for verified overlays, notes, and media assignments.
- Import UI with dry-run, diff, approve, rollback.
- Translation review, terminology, conflict resolution, and export.
- Audit log viewer.
- CSRF, rate limiting, session security.
- **Exit gate:** every mutation is authenticated and audited; rollback tested.

### Phase 6 — Hardening, QA, and deployment

**Goal:** production readiness.

- Unit, integration, and end-to-end tests.
- Accessibility, responsive, and performance audits.
- SEO metadata, sitemap, canonical URLs, structured data.
- CI pipeline and reproducible builds.
- Deploy target validation (Node or Cloudflare) with admin/API smoke tests.
- Backup/restore and monitoring.
- **Exit gate:** clean build, tests pass, deployment verified, rollback rehearsed.

---

## 11. Decisions required before Phase 1

1. **Canonical Vietnamese master:** archive v2.33.0 master or dist v2.35.2 updated textmap? The two differ on 1,050 values.
2. **External item dataset:** exclude the 382-row dataset, or supply provenance and approve quarantine review? It has 255 IDs absent from source.
3. **Deployment target:** Node server with SQLite, or Cloudflare Pages + D1 with a separate admin strategy?
4. **Admin scope:** local single-user CMS, or multi-user with roles and authentication?
5. **Weapons module:** map “weapons” to existing equipment only, or wait for a verified weapon source table?
6. **English policy:** proposal-only translations, or is an official EN source available elsewhere?
7. **Media policy:** proceed with placeholders until assets are supplied, or pause media UI until verified files exist?
8. **Source workspace:** approve copying the chosen source datasets into `ScarletTide-Wiki/data/source/` (originals stay untouched in Download).

---

## 12. Audit scope and limitations

- Inspection was **read-only**. Source ZIPs were extracted to `/data/data/com.termux/files/usr/tmp/opencode/phase0` for analysis.
- All 156 game tables and the 10,396-key TextMaps were parsed; counts and duplicate checks were computed directly.
- The legacy server was started from the temp copy with an isolated `ZEROERA_USER_DATA_DIR`; health/catalog/table/home endpoints were verified.
- The full legacy test suite was **not** run because several tests hardcode `/mnt/data` paths. Static JS syntax was not exhaustively re-run for every release variant.
- No browser-based visual QA, mobile QA, or accessibility audit was performed.
- No network verification of official game sources was performed; this audit only describes files present on the device.
- Derived dataset counts are taken from their own metadata where present and cross-checked against the source tables where possible.
- The 382-item external dataset was inspected structurally but its provenance could not be verified.

---

## 13. Bottom line

The data is real, rich, and largely well-audited. The legacy app is functional and has good information architecture. But the requested SvelteKit product does not exist yet, the game database is not normalized, import governance is missing, English and media are absent, and there are competing Vietnamese sources.

The correct next step is **not** to start building screens. It is to approve the source-of-truth decisions, then scaffold the SvelteKit foundation and build the import/validation layer before any public module is considered complete.
