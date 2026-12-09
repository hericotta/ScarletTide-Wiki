# UI/UX Improvement Backlog

Owner: continuous UI/UX pipeline · Last updated: 2026-12-09 · Base commit: `656a25a`.

Priority: **P0** broken/unusable/inaccessible, **P1** significant hierarchy or usability, **P2** consistency/polish, **P3** minor aesthetic.

Status: `NEW`, `TRIAGED`, `IN PROGRESS`, `IMPLEMENTED`, `VERIFIED`, `BLOCKED`, `REJECTED`.

## P0

| ID | Area | Problem / evidence | Action | Status |
| --- | --- | --- | --- | --- |
| UX-001 | Public detail pages | Equipment, story and stage pages exposed raw JSON; item pages exposed raw JSON, provenance, source table and internal IDs. | Remove technical panels from public detail pages; keep data in API/admin; add regression checks. | **VERIFIED** (`DET-002/003/005/007/010`) |
| UX-002 | Public detail pages | Internal `ID ...` chips and source keys appeared across buffs, drops, enemies, equipment, recipes, skills, stages, story and items. | Remove ID/source-key chips from public entity detail; keep game-facing stats. | **VERIFIED** (`DET-010`) |
| UX-003 | Public assets | Six oversized splash animations were Git-ignored, and several tracked splash files were incomplete/oversized, making clean-checkout tests fail. | Include complete validated assets; remove ignore exceptions; keep build reproducibility. | **VERIFIED** (`npm test`, `assets.test.mjs`) |

## P1

| ID | Area | Problem / evidence | Action | Status |
| --- | --- | --- | --- | --- |
| UX-004 | Character detail | The section bar is anchor-based (`AnchorTabs`), not a true Nanoka-style ARIA tab panel. Content is one long page. | Implement `SectionTabs` with ARIA tablist/tabpanel semantics, roving tabindex, Arrow/Home/End keys, hash deep links and a no-JS fallback where all panels remain visible. | **VERIFIED** (`SectionTabs.svelte`, `DET-011`) |
| UX-005 | Character detail | Skill icons are 44px slots but are placeholders; real skill asset mapping is not verified. | Verified 2026-12-09: `static/` has only `placeholders/skill.svg`; the asset manifest has 65 assets, **0 skill assets**, 0 verified assets. Cannot map real icons. | **BLOCKED** (missing skill assets; keep placeholder) |
| UX-006 | Character detail | Level table and ascension/break table were separate; users had to switch mental models. | Unified progression table with type, level/break, HP/ATK/DEF, EXP, gold, cap. | **VERIFIED** (character detail) |
| UX-007 | Character detail | Splash art mode was implicit; no user control when both animated and still exist. | Add explicit animated/still toggle with reduced-motion fallback. | **VERIFIED** (`SplashArt`, `DET-001`) |
| UX-008 | Character listing | Cards need consistent rarity and portrait treatment; mobile must remain three columns. | Keep 3:4 portrait, 3-col mobile, rarity badge, consistent truncation. | **VERIFIED** (`CHAR-001/003`) |
| UX-009 | Equipment performance | Public `/equipment` measured ~4.1s once; local server TTFB is 19–33ms. | Measure server vs browser; classify tunnel latency; add local performance budget; do not remove content. | **VERIFIED (APP) / MONITORING (TUNNEL)** (`PERF-001`) |
| UX-010 | Visual QA | No screenshot baseline across representative viewports. | Add screenshot suite with 5 viewports and approved baselines; keep platform-specific baselines out of the default cross-platform suite. | **VERIFIED** (`qa/src/visual/visual.mjs`) |
| UX-011 | Other public pages | Detail-page vocabulary and layout still vary between modules (buffs, drops, enemies, recipes, skills, stages, story). | Audit one module family per cycle; extract shared detail primitives. Delivered: `DetailBreadcrumb` on seven detail routes (`DET-012`) and `DetailHeader` on buffs, drops, enemies, equipment, recipes, skills, stages, story and items (`DET-013`). Aside abstraction is deferred: only tide-scars and admin use asides, and they are structurally different. | **IN PROGRESS** |
| UX-012 | Navigation | Global search is a route, not a shell-level command search (`Ctrl K`). | Add shell search affordance with focus management; reuse existing search API. Delivered: `GlobalSearch` dialog in the topbar (click, `Ctrl/Cmd+K` or `/` to open; Escape/backdrop close; focus restore; Arrow/Home/End navigation; loading/empty/error/retry states; clear query) backed by `/api/search`, a thin grouping wrapper over the existing `search()` index semantics. The topbar trigger keeps `href="/search"` as the no-JS fallback; the full `/search` page is unchanged. | **VERIFIED** (`GlobalSearch.svelte`, `api/search`, `GS-001`–`GS-006`, `API-007`) |
| UX-020 | Data presentation | Raw JSON/enums/ids/field names and permille symbols leaked into public UI (equipment suit JSON, story internal comments, `SkillTypeAttack`, bare position ids, `AttrHp` labels, raw birthday floats). | Shared semantic presentation layer: `attribute-registry.ts` (field/id→localized name+unit, verified via TextMap/AttrPower), `enum-display.ts` (equipment positions, skill/item types), locale-aware `formatTypedValue`/`formatBirthday` in `format.ts`. Unverified ids use explicit fallbacks — see `docs/localization/global-presentation-audit.md`. | **IN PROGRESS** (`PRES-001`–`PRES-008`, unit tests; element/career/stage/attr-id mappings BLOCKED pending verified sources) |
| UX-021 | Data presentation | Residual leaks after UX-020: `t()` could render raw keys, skills list `[object Object]` + raw dropdown tokens, search subtitle/excerpt tokens, buff DataName lines, table names in page copy (full pipeline: `qa/reports/ux-021/audit.md`). | Harden resolver (never render keys), registry metadata (`verified`/`category`), search token resolvers, localized skills summary/dropdown, identifier removal, de-technicalized copy (vi/en/zh), explicit raw-inspector labeling. | **VERIFIED** (PR pending merge at time of writing; `PRES-009`–`PRES-012`, unit tests 12/12, full QA 121 passed; blocked mappings unchanged from UX-020) |

## P2

| ID | Area | Problem / evidence | Action | Status |
| --- | --- | --- | --- | --- |
| UX-013 | Data freshness | Data version and last update are not prominent on public pages. | Add compact version/update block to shell or home. Delivered: sidebar footer freshness row (`shell.dataUpdated` + `formatTimestamp(meta.generatedAt)`, locale-formatted, hidden when invalid) under the existing tables/records counts; no invented version field. | **VERIFIED** (`Sidebar.svelte`, `NAV-008`) |
| UX-014 | Changelog | No public “what changed” view for data revisions. | Add changelog page from normalized data versions/diffs. | **NEW** |
| UX-015 | Component consistency | Several detail pages duplicate header/breadcrumb/aside patterns. | Extract `EntityDetailHeader`, `DetailAside`, `SectionNav` primitives. | **NEW** |
| UX-016 | Filtering | Filter bars vary by module; active-filter chips are inconsistent. | Standardise search → facets → sort → reset → active chips. | **NEW** |
| UX-017 | Image loading | Lazy/eager policy is inconsistent outside character detail. | Apply the asset rules in the design system; verify broken-image fallbacks. | **NEW** |

## P3

| ID | Area | Problem / evidence | Action | Status |
| --- | --- | --- | --- | --- |
| UX-018 | Polish | Minor spacing and label inconsistencies across panels. | Batch with P2 work after evidence. | **NEW** |
| UX-019 | Motion | No systematic motion tokens beyond reduced-motion fallback. | Define 150–250ms transitions; avoid decorative motion. | **NEW** |

## Blocked / not tested

| Area | Status | Reason |
| --- | --- | --- |
| Authenticated admin CRUD UX | **BLOCKED** | Requires an approved staging environment and dedicated test account. |
| Production data editing UX | **NOT AUTHORIZED** | Production mutation is forbidden. |
| HoYolab reference inspection | **BLOCKED** | Fetch returned no inspectable content; no bypass attempted. |
| Cross-browser visual parity | **NOT TESTED** | Only Chromium is exercised. |
| Pixel-perfect visual regression in CI | **NOT TESTED** | Baselines are renderer/platform specific; local Termux baselines are kept in `qa/baselines/visual/termux/`. |
| Stress/load/soak UX testing | **NOT TESTED** | Requires a safe environment. |

## Next cycle selection rule

Choose the highest-priority item that is not blocked and has reproducible evidence. **UX-005 is currently BLOCKED** by missing skill assets. **UX-012 is VERIFIED** (shell-level global search). **UX-020 is IN PROGRESS**: semantic presentation registries shipped; remaining element/career/stage/attribute-id mappings are BLOCKED on verified sources (explicit fallbacks in UI). Continue **UX-011** only if a new repeated detail primitive is evidenced; otherwise take the highest P2 item with reproducible evidence (UX-016 filter consistency or UX-013 data-version visibility). Do not restyle accepted components without new evidence.
