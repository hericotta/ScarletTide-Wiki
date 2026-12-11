# Scarlet Tide · ZeroERA Database

A database/wiki for **Thủy Triều Đỏ: ZeroERA**, built from the supplied game tables, Chinese TextMap, item catalog, Crowdin XLIFF, and clearly-labelled secondary translation files.

The project is intentionally database-first: every record keeps its source file, source table, original ID, and source row. Missing translations, unresolved links, empty source tables, and unverified media are shown as such instead of being filled with guessed content.

## Stack

| Layer | Version / choice |
|---|---|
| SvelteKit | `3.5.x` |
| Svelte | `5.60.x` |
| TypeScript | `6.0.x` |
| Vite | `8.4.x` |
| Tailwind CSS | `4.3.x` |
| Adapter | `@sveltejs/adapter-node` |
| Runtime | Node.js 24 |
| Data read model | Normalized JSON under `data/normalized/` |

SvelteKit 3-specific notes:

- There is no `svelte.config.js`; the adapter is configured in `vite.config.ts`.
- `$lib` is not used. The project uses `#lib` / `#lib/*` package imports and matching TypeScript paths.

## Quick start

```bash
npm install
npm run data:build      # verifies hashes and regenerates data/normalized/
npm run data:validate   # validates counts, IDs, links, provenance, and hashes
npm run check           # svelte-check
npm test                # node:test
npm run build           # production build via adapter-node
npm run test:e2e        # spawn the built server and smoke-test routes + admin dry-runs
npm run test:auth       # smoke-test admin login, session, dry-run access, and logout
npm run dev             # development server
```

`data/normalized/*.json` is generated and ignored by Git. A fresh checkout must run `npm run data:build` before development or production use.

For an adapter-node production preview:

```bash
npm run build
ORIGIN=http://127.0.0.1:4173 BODY_SIZE_LIMIT=8M PORT=4173 HOST=127.0.0.1 node build
```

`ORIGIN` keeps SvelteKit's CSRF origin check aligned with the local HTTP URL. `BODY_SIZE_LIMIT` is required for JSON/ZIP dry-run uploads above adapter-node's 512 KiB default. Behind a reverse proxy, configure `ORIGIN` or the adapter-node protocol/host headers instead.

Admin authentication is optional locally but enforced whenever it is configured. See `docs/ADMIN_AUTH.md` for generating `ADMIN_PASSWORD_HASH` and `ADMIN_SESSION_SECRET`.

No production deployment is performed by this repository.

Deployment options (Netlify free subdomain, Render/Railway/Fly.io, VPS + Docker + Caddy, or a manual Node service), environment variables, HTTPS, and the difference between a live site and real-time CMS editing are documented in `docs/DEPLOYMENT.md`.

## Routes

| Route | Purpose |
|---|---|
| `/` | Dashboard, source status, module summary, featured characters, story |
| `/characters`, `/characters/[id]` | Characters, stars, levels, skills, resonance, subcards, voices |
| `/tide-scars`, `/tide-scars/[id]` | Tidemark cards (SubCard system), levels, breakthroughs, talents, tiered effects, story |
| `/skills`, `/skills/[id]` | Skills, descriptions, cooldowns, owners |
| `/equipment`, `/equipment/[id]` | Equipment, suits, main attribute references |
| `/items`, `/items/[slug]` | Item catalog and source-item table browser |
| `/source-items/[slug]` | Individual source-table item record |
| `/enemies`, `/enemies/[id]` | Monsters, levels, skills, stage and drop references |
| `/buffs`, `/buffs/[id]` | Buffs and effects |
| `/drops`, `/drops/[id]` | Drop packs, pools, rewards, stages |
| `/recipes`, `/recipes/[slug]` | Recipe and ItemCompose records |
| `/stages/[id]` | Stage detail, preview monsters, drops |
| `/story`, `/story/[slug]` | Story/lore archive |
| `/search` | Global search across normalized entities |
| `/database`, `/database/[table]` | Raw immutable table browser |
| `/admin` | Read-only data status, JSON dry-run inspector, and safe ZIP analysis |
| `/admin/login` | Admin sign-in and sign-out |
| `/api/raw/[table]` | Raw source-table JSON download |
| `/api/locale/[locale]` | Locale cookie switch |

Locales: Vietnamese (`vi`, default), Simplified Chinese (`zh`), English (`en`). The locale is stored in the `locale` cookie and resolved in `hooks.server.ts`.

## UI, accessibility, and performance

- Theme references the public ZeroERA site palette: `#0d0f14` background, crimson accents (`#c41d3b`, `#e2334f`, `#ff5a74`), neutral grays, and a warm off-white. Archivo Black is self-hosted for display headings.
- Responsive dark shell with collapsible desktop sidebar and mobile drawer.
- Mobile drawer closes with `Escape`, locks background scrolling, leaves the tab order when closed, and exposes `aria-expanded` / `aria-controls`.
- Skip-to-content link, visible focus outlines, `aria-current` pagination, reduced-motion support, and horizontally scrollable data tables.
- Sidebar counts and status labels come from normalized metadata and the active locale instead of hardcoded English text.
- Search index text is lowercased once and cached; raw-table filtering caches per-row haystacks.
- `/api/raw/[table]` returns an ETag and supports `If-None-Match` / `304`, with a one-day cache and stale-while-revalidate.
- Raw-table file paths are resolved and checked against the source-table directory boundary.
- Character pages group skills into Normal Attack, Skill, Ultimate, and Resonance (1–5), with level sliders for character levels and skill scaling where `HeroTalentLevel` data exists.
- Tidemark pages expose level, breakthrough, talent, and tiered-effect sliders from `SubCard*` tables.
- Enemy pages show Unit combat stats, resolved combat skills, and a MonsterGrowth stat slider.
- Vietnamese name corrections (`Lưu Phong → Liufeng`, `Yongzhou → Oday`) are applied deterministically during normalization and recorded in `localization.json`; source files are not modified.
- Splash art is resolved through one manifest-backed naming convention and verified against the original `Zeroera Asset` folder. Sixteen animated WebPs preserve every frame, timing, alpha channel, and infinite-loop metadata; fourteen are display-sized derivatives capped below static-host file limits while the originals remain untouched. Character/Tidemark heroes load eagerly with reduced-motion and broken-image fallbacks.

## Data model

Source inputs are immutable copies. Primary sources are verified from `data/source/SHA256SUMS`; secondary translation inputs are verified from `data/secondary/SHA256SUMS`.

```text
data/
  source/                  immutable primary inputs
    game-tables/           extracted 156 tables
    SHA256SUMS
  secondary/               secondary translation inputs, hash-verified
    game_items_vi.json
    game_items.json
    SHA256SUMS
  reference/               UI reference archive only
  normalized/              generated read models (ignored by Git)
```

Normalized files:

| File | Contents |
|---|---|
| `meta.json` | generation metadata, source verification, counts, localization stats, warnings |
| `tables-index.json` | 156 table inventory with fields, counts, hashes |
| `characters.json` | 22 character dossiers with grouped skills, resonance variants, level/break tables, voices, talents, and linked Tidemarks |
| `tidemarks.json` | 20 Tidemark cards (SubCard system) with levels, breakthroughs, talents, tiered effects, story, and linked characters |
| `skills.json` | 278 skills |
| `equipment.json` | 54 equipment records |
| `items.json` | 382 item-catalog records |
| `source-items.json` | 296 source-table item records |
| `enemies.json` | 59 monsters |
| `buffs.json` | 8 buffs |
| `drops.json` | 168 drop packs |
| `recipes.json` | 42 recipes + 30 ItemCompose records |
| `stages.json` | 108 stages |
| `story.json` | 1,214 story/lore records |
| `search-index.json` | 2,573 search documents |
| `localization.json` | resolved VI map, translation-source map, stats |

Latest verified counts:

- 156 tables / 14,286 source records
- 22 characters, 20 Tidemarks, 278 skills, 54 equipment
- 382 item catalog records, 296 source item records
- 59 enemies, 8 buffs, 168 drops
- 72 recipes, 108 stages, 1,214 story records
- 2,573 search documents

## Localization policy

The translation pipeline is deterministic and does not invent machine translations.

1. **Crowdin XLIFF is the primary source.** Only non-empty, non-conflicting targets whose state is `translated` or `final` and whose source text matches the Chinese TextMap are imported directly.
2. **Secondary sources are used only where Crowdin is missing.** The hash-verified files `game_items_vi.json` and `game_items.json` provide item names, descriptions, and exact source-text matches. Vietnamese is used for VI; the existing English fields are marked as secondary.
3. **Existing translations are reused by exact source text.** If a key has no direct translation but its Chinese text has exactly one translation under another key, that translation is reused and labelled `reuse-crowdin`.
4. **Original Chinese is kept when context is insufficient.** Records without a safe translation show the Chinese text with a `ZH` fallback badge. No translation is fabricated.
5. **Conflicts are not guessed.** Four conflicting TextMap keys are excluded from direct VI import:
   `DesIgna_Attack_1`, `DesServal_Ultimate_1`, `NameIgna_Attack_1`, `NameServal_Ultimate_1`.

Latest coverage:

- 10,237 of 10,396 TextMap keys have a Vietnamese value
- 1,164 direct Crowdin keys
- 669 secondary-source keys
- 203 exact-text reuse keys
- 382 item names and 356 item descriptions have secondary VI translations
- 60 VI name occurrences corrected (`Lưu Phong → Liufeng`, `Yongzhou → Oday`) without modifying source files
- 528 story records still have no Vietnamese text in any supplied source and remain Chinese with a fallback marker

Translation provenance is exposed in `LocalizedText` tooltips, detail-page provenance panels, `localization.json`, and `/admin`.

## Admin scope

`/admin` is **read-only**.

Implemented:

- admin authentication when `ADMIN_PASSWORD_HASH` and `ADMIN_SESSION_SECRET` are configured
- scrypt password verification, HMAC-SHA256 signed sessions, httpOnly/SameSite=Strict cookies, and 8-hour expiry
- login throttling (five failed attempts per client address per 15-minute window, in process memory)
- source and secondary-source hash verification
- record and table counts
- localization source coverage
- warnings and table integrity
- in-memory JSON dry-run inspection (pasted or uploaded JSON, 1,000,000-byte limit)
- inferred field structure: observed types, present/missing/null counts, and samples
- duplicate-ID and invalid-row detection inside the supplied JSON payload
- in-memory ZIP dry-run analysis with strict limits: 4 MB archive, 1 MB per JSON entry, 8 MB total uncompressed, 256 entries
- ZIP path-traversal rejection, duplicate-entry detection, oversized-entry reporting, ignored metadata detection, and per-entry JSON analysis
- no archive member or uploaded file is written to disk

Not implemented:

- authorization roles or multiple admin identities
- persistent sessions or server-side session revocation
- import commit or staging persistence
- translation editing/approval
- persistent change log
- rollback
- general CMS content editing
- table-specific JSON Schema validation (the dry-run infers structure but does not claim official schema conformance)

The UI states these limitations explicitly. Do not deploy the admin route publicly without HTTPS and a reviewed configuration.

## Known limitations

- No official English game localization exists. English is limited to `Hero.NameEng` plus clearly-labelled secondary item fields.
- No complete canonical Vietnamese master exists. Crowdin alone covers a small fraction of TextMap keys.
- Hero and Tidemark pages show splash art resolved through `data/assets/splash-registry.json`, which `scripts/assets/originals.mjs` generates from the verified R2 staging originals. Verified originals live at content-stable paths under `static/assets/{characters,tidemarks}/<entityId>/`; the few website files without a staging original stay at their legacy `static/assets/splash/` path until their origin is verified. Missing slots automatically fall back to a placeholder panel.
- Splash art is mapped to playable characters and Tidemarks in `data/assets/asset-mapping.json`; entities without supplied art remain placeholder-only. See `data/assets/downgraded-assets-audit.json` and `data/assets/asset-deployment-report.json`.
- Five reserve-character renders in `Zeroera Asset` (Chonglan, LuWuyuan, Cangqi, Trophy, Tyr) have no playable `Hero` row and are intentionally not integrated. Two Severin idle files are byte-identical duplicates.
- No verified skill/equipment/item/enemy/UI/story/video asset manifest exists because those source assets were not supplied.
- Five source tables are empty: `Activity`, `Blueprint`, `EquipLevelUP`, `SkinVoice`, `VoiceFestival`.
- Nine `Stage.MonsterPreview` references do not resolve to `Monster` records and are marked unresolved.
- Item IDs are not globally unique; item identity is `(id, type)`, and source-item identity is `(table, id)`.
- No formal JSON Schemas exist for all 156 tables; the validator checks the normalized read model and inventory, not every source field.
- Admin sessions are stateless: a copied cookie stays valid until expiry, and logout cannot revoke it server-side.
- Admin login throttling is in-memory, resets on restart, and is not shared between server processes.
- A local Git repository has an `origin` remote configured, but nothing has been pushed.

## Verification

Latest local checks:

| Command | Result |
|---|---|
| `npm run data:build` | passed; 16 files, 15.90 MB |
| `npm run data:validate` | passed; 2 warnings |
| `npm run assets:validate` | passed; 36 assets, 16 animations, 0 errors, 0 missing references |
| `npm run check` | 0 errors, 0 warnings |
| `npm test` | 34 passed, 0 failed, 1 skipped by default; 35/35 with `ZEROERA_ASSET_DIR` set |
| `npm run build` | passed; no asset exceeds 25 MB |
| `npm run test:e2e` | 39 HTTP checks passed against the built adapter-node server, including served animation bytes/loop/MIME |
| `npm run test:auth` | 9 auth checks passed: redirect, login, wrong password, session, dry-run access, denial, logout |
| `npm run build:netlify` | passed; Netlify function generated; no asset exceeds 25 MB |
| Netlify function direct test | home, admin, login, character, story, raw API, 404, and JSON dry-run POST behaved correctly |
| production smoke test | all major routes returned 200; unknown route returned 404 |
| admin dry-run smoke test | JSON inspect and ZIP inspect returned 200; ZIP traversal path flagged, no writes |

See `PROGRESS.md` for the phase log, `docs/ASSET_AUDIT_AND_REPAIR.md` for the asset inventory and repair report, and `docs/` for the source audit.
