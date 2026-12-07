# UI Engineering Audit — Scarlet Tide: ZeroERA Wiki

Date: 2026-12-07
Status: Phase 0 complete (audit only; no UI rewrite in this phase)

## 1. Executive summary

The project is not a greenfield mockup. It is a working SvelteKit 3 / Svelte 5
application with a verified data pipeline, 28 page routes, two API routes,
reusable domain components, admin authentication, and automated checks.

The right strategy is **incremental consolidation**, not a rewrite:

1. Keep the existing SvelteKit architecture, normalized JSON read model, i18n,
   provenance, and admin security.
2. Extract the missing shared UI primitives (`EntityCard`, `EntityGrid`,
   `SectionHeader`, `DataTable`, `FilterBar`, `EntityDetailLayout`, tabs).
3. Refactor modules one at a time, verifying build and routes after each.
4. Keep the current ZeroERA crimson identity. Use Nanoka.cc only for
   information architecture and compact browsing patterns, not its purple
   branding.
5. Do not invent a separate Weapons module: the source has `Equip`, not
   `Weapon`.

## 2. Architecture audit

| Layer | Current implementation |
|---|---|
| Framework | SvelteKit 3.5.x |
| UI runtime | Svelte 5.60.x |
| Language | TypeScript 6.0.x |
| Bundler | Vite 8.4.x |
| Styling | Tailwind CSS 4.3.x with `@theme` tokens in `src/app.css` |
| Runtime | Node.js 24 (Termux, Android arm64) |
| Adapters | `@sveltejs/adapter-node` default; `@sveltejs/adapter-netlify` when `DEPLOY_TARGET=netlify` |
| Data read model | Normalized JSON in `data/normalized/` |
| Data pipeline | `scripts/build-data.mjs` + `scripts/validate-data.mjs` |
| Tests | `node:test`, plus HTTP smoke and auth smoke scripts |
| Admin | scrypt password + HMAC session cookie; read-only |

Source inputs are immutable copies under `data/source/` and
`data/secondary/`, hash-verified by `SHA256SUMS`. Raw records keep their
original IDs, field names, Chinese text, and provenance. Normalized entities are
generated into `data/normalized/` and ignored by Git.

## 3. Existing routes

28 page routes and 2 API routes:

- Home `/`
- Characters `/characters`, `/characters/[id]`
- Tidemarks `/tide-scars`, `/tide-scars/[id]`
- Skills `/skills`, `/skills/[id]`
- Equipment `/equipment`, `/equipment/[id]`
- Items `/items`, `/items/[slug]`, source items `/source-items/[slug]`
- Enemies `/enemies`, `/enemies/[id]`
- Buffs `/buffs`, `/buffs/[id]`
- Drops `/drops`, `/drops/[id]`
- Recipes `/recipes`, `/recipes/[slug]`
- Stages `/stages/[id]`
- Story `/story`, `/story/[slug]`
- Search `/search`
- Raw database `/database`, `/database/[table]`
- Admin `/admin`, `/admin/login`
- APIs `/api/raw/[table]`, `/api/locale/[locale]`

Missing from the directive's navigation: a separate Weapons module, Materials
module, and Changelog module.

## 4. Existing reusable components

18 components in `src/lib/components/`:

`CandidateLinks`, `EmptyState`, `Icon`, `ItemDetailView`, `JsonBlock`,
`LocalizedText`, `PageHeader`, `Pagination`, `Provenance`, `RangeControl`,
`Sidebar`, `SkillPanel`, `SplashArt`, `StatCard`, `StatChips`, `TalentPanel`,
`TideTalent`, `Topbar`.

Strengths: provenance display, localized text with fallback badges, range
controls, splash-art fallback, pagination, and a single icon system.

Missing shared primitives: `EntityCard`, `EntityGrid`, `SectionHeader`,
`DataTable`, `FilterBar`, `ActiveFilterChips`, `EntityDetailLayout`,
`DetailTabs`, `LoadingState`, `ErrorState`, `MultiplierTable`, `MaterialList`,
`CopyId`, and a reusable changelog entry.

## 5. Data inventory

All values come from `data/normalized/meta.json` after the latest build.

| Dataset | Count |
|---|---:|
| Source tables | 156 |
| Source table records | 14,286 |
| Characters | 22 |
| Tidemarks (SubCard) | 20 |
| Skills | 278 |
| Equipment (Equip) | 54 |
| Item-DB records | 382 |
| Source-table item records | 296 |
| Enemies | 59 |
| Buffs | 8 |
| Drops | 168 |
| Recipes / composition | 72 |
| Stages | 108 |
| Story records | 1,214 |
| Search documents | 2,573 |

Normalized JSON is about 13.5 MB. Large files: `characters.json` (3.2 MB),
`enemies.json` (3.0 MB), `tide-scars.json` (1.8 MB), `story.json` (1.7 MB),
`search-index.json` (1.3 MB).

Data limitations already documented: 5 empty source tables, 9 unresolved
`Stage.MonsterPreview` references, item IDs unique only as `(id, type)`, and no
official English game localization.

## 6. Asset inventory

- 156 extracted game-table JSON files.
- Chinese TextMap, item catalog, Vietnamese XLIFF, and secondary translation
  files in `data/source/` / `data/secondary/`.
- 30 splash-art files in `static/assets/splash/` (about 157 MB after
  compression): 9 heroes with animated/still art, 8 Tidemarks with still Sub1
  art, 4 Tidemarks with animated Sub1 art.
- Asset mapping is by **naming convention**, not an official entity/slot
  manifest: `{Base}_idle.webp`, `{Base}_FullArt-T.png`,
  `{Base}Sub1_idle.webp`, `{Base}Sub1_FullArt-T.png`.
- Missing art is explicitly rendered as a placeholder panel.
- No verified icons, weapon images, enemy portraits, or material icons exist
  beyond the source icon *names* (strings), so those stay placeholders.
- Large animated WebPs are a Git/push and mobile-bandwidth risk.

## 7. Design-token assessment

Current tokens are centralized in `src/app.css` under Tailwind's `@theme`:

- dark ink scale (`ink-950` … `ink-100`)
- ZeroERA crimson (`ember-500` … `ember-600`)
- warm gold accent
- semantic jade/sky/violet
- panel shadow and radius
- Archivo Black display font (self-hosted), Noto Sans/Inter body stack

The directive contains **two different suggested palettes**: a navy/red
database palette and a purple Nanoka-inspired palette. The project already has
an official-site-derived crimson palette. Recommendation: keep the crimson
ZeroERA identity and add semantic aliases (`--color-bg`, `--color-panel`,
`--color-card`, `--color-border`, `--color-text`, `--color-accent`) so future
theme changes do not require touching components. Do not adopt the purple
palette unless the user explicitly asks to rebrand.

## 8. UI implementation assessment

Working now:

- Responsive dark shell with sticky topbar.
- Collapsible desktop sidebar, persisted in `localStorage`.
- Mobile drawer with overlay, `Escape` close, body scroll lock, and
  `aria-expanded` / `aria-controls`.
- Skip link, focus styling, reduced-motion support.
- Listing search/filter/sort/pagination on the main modules.
- Character depth: grouped skills, resonance, skill scaling, level/break
  tables, talents, voices, story, linked Tidemarks.
- Tidemark depth: level, breakthrough, talent, and tiered-effect sliders.
- Enemy depth: Unit combat stats, combat skills, MonsterGrowth slider.
- Translation fallback and provenance.
- Raw table browser with ETag/304 API.

Gaps against the directive:

- No shared entity-card/grid/table/filter/detail-layout primitives.
- No tab navigation on detail pages; content is one long page.
- Homepage lacks recent weapons/items/enemies and changelog sections.
- No Changelog route or changelog data source.
- No separate Weapons route: `Equip` is the only weapon/equipment source.
- No Materials route: source items are folded into `/items` tabs.
- Loading and error states are limited to SvelteKit's error page and SSR.
- Some user-facing strings remain hardcoded in English outside `i18n.ts`.
- No browser-level viewport, interaction, or accessibility automation.
- No lint/format script.
- Large splash assets are not delivered through an image-optimization
  pipeline.

## 9. Missing dependencies and blockers

Recommended, not yet installed:

- **Playwright** for viewport, interaction, and accessibility checks at the
  required widths (360–1920 px).
- **sharp** or an external image pipeline for responsive splash-art variants.
- **Git LFS** (or a CDN) if large animated assets must be versioned.
- Optional ESLint/Prettier for consistent source style.

Hard blockers / constraints:

1. No browser automation is currently available in this Termux environment,
   so exact viewport screenshots and console-error checks cannot be claimed.
2. There is no `Weapon` table. A truthful separate Weapons module requires
   classifying `Equip` records by `Position`/type first.
3. There is no changelog data source. A Changelog page would need an authored
   `data/changelog.json` or Git-derived history.
4. Splash assets are large; GitHub pushes repeatedly timed out (HTTP 408).
5. GitHub credentials are not available inside this environment, so pushes
   must be run by the user.
6. Admin write features (import commit, staging, rollback, CMS editing) are not
   implemented and must not be presented as complete.

## 10. Proposed component structure

```text
src/lib/
  navigation.ts                 single nav config for sidebar/topbar
  components/
    ui/
      SectionHeader.svelte
      EntityCard.svelte
      EntityGrid.svelte
      DataTable.svelte
      TableValue.svelte
      CopyId.svelte
      FilterBar.svelte
      ActiveFilterChips.svelte
      LoadingState.svelte
      ErrorState.svelte
      DetailLayout.svelte
      DetailTabs.svelte
      StatTile.svelte
      MaterialList.svelte
      MultiplierTable.svelte
      SkillCard.svelte
      ChangelogEntry.svelte
```

Existing components should be extended rather than duplicated:
`EmptyState`, `Pagination`, `PageHeader`, `RangeControl`, `SplashArt`,
`StatChips`, `Provenance`.

## 11. Phased implementation plan

### Phase 1 — Design system and shell

- Add semantic token aliases over the existing crimson palette.
- Extract navigation config from `Sidebar.svelte`.
- Add `SectionHeader`, `LoadingState`, `ErrorState`.
- Keep the current shell; fix only verified issues.
- Verify: check, tests, build, smoke.

### Phase 2 — Database UI primitives

- Build `EntityCard`, `EntityGrid`, `DataTable`, `FilterBar`,
  `ActiveFilterChips`, `CopyId`.
- Refactor Characters listing first as the reference module.
- Then apply to Tidemarks, Skills, Equipment, Items, Enemies, Buffs, Drops,
  Recipes, Story.
- Keep URL query state and summary projections to control payload size.
- Verify each module after migration.

### Phase 3 — Entity detail layout

- Build `DetailLayout` and `DetailTabs`.
- Character tabs: Overview, Stats, Skills, Talents, Voices, Story, Related.
- Then adapt Equipment, Items, Enemies, Buffs, Recipes, Tidemarks.
- Preserve raw JSON and provenance panels.

### Phase 4 — Combat data UI

- Generalize `SkillPanel` for Normal Attack, Skill, Ultimate, Resonance,
  Passives, and conditional abilities.
- Add `MultiplierTable` with expandable rows and horizontal scrolling.
- Keep bonus abilities separate from active skills.
- Add progression cards for hero stars/breaks and Tidemark tiers.

### Phase 5 — Calculators

- Only where source data supports it: hero level/break costs, skill/talent
  scaling, Tidemark level/break/talent.
- Clearly mark partial calculations when material mappings are incomplete.
- Test calculations against source records.

### Phase 6 — Remaining modules

- Weapons: classify within Equipment unless a real weapon schema is found.
- Materials: add a source-item category filter/tab.
- Changelog: only after an authored changelog source is approved.
- Story/search/admin integration.
- Localization pass for remaining hardcoded labels.

### Phase 7 — Admin/localization

- Keep the current read-only admin until persistent staging, authorization,
  change log, and rollback exist.
- Do not enable write access without a recoverable data store.

### Phase 8 — Testing and optimization

- Install Playwright if the environment supports it.
- Check 360, 390, 640, 768, 1024, 1280, 1440, 1920 px.
- Keyboard, focus, drawer, pagination, filters, tabs.
- Optimize splash images with responsive variants.
- Final build, route smoke, auth smoke, accessibility pass.

## 12. Design decisions to confirm

1. **Palette:** keep ZeroERA crimson (recommended) or adopt the Nanoka purple
   palette?
2. **Weapons:** keep them inside Equipment (recommended, matches source) or
   split using `Equip.Position` after classification?
3. **Changelog:** create an authored changelog file, or omit the route?
4. **Assets:** keep large animated WebP files in Git, move to Git LFS, or host
   them separately?
5. **Detail pages:** adopt tabs everywhere, or only on complex entities such as
   Characters and Tidemarks?

## 13. Phase 0 status

Files created: `docs/UI_ENGINEERING_AUDIT.md`
Files modified: none
Components implemented: none
Routes implemented: none
Data sources integrated: none in this phase
Build status: no code changed; last verified baseline is `npm run check` clean,
30 unit tests passing, adapter-node build passing, 33 HTTP smoke checks, and 9
auth smoke checks.
Known bugs: none newly found in this audit.
Remaining work: Phases 1–8 above.
Blockers: browser automation unavailable locally, no separate Weapon schema,
no changelog source, large assets, no GitHub credentials in this environment.
