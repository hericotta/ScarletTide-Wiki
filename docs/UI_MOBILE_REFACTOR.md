# Mobile UI refactor and public entity presentation

Date: 2026-12-08
Branch: `dev/zeroera-hosting`

## Scope

This refactor was performed on the development branch only. The main worktree
and its pre-existing modifications were not changed.

## Reusable components

Kept and reused:

- `PageHeader`
- `Pagination`
- `EmptyState`
- `Icon`
- `SplashArt`
- `RangeControl`
- `StatChips`
- `SkillPanel`
- `TalentPanel`
- `TidemarkTalent`
- `LocalizedText`
- `Provenance` and `JsonBlock` remain available for Admin/Data Inspector.

Added:

- `EntityPlaceholder.svelte` — square 1:1 category placeholder.
- `EntityCard.svelte` — rectangular, entirely clickable entity card.
- `entity-display.ts` — category-to-placeholder mapping.

## Routes affected

- `/characters` and `/characters/[id]`
- `/tide-scars` and `/tide-scars/[id]`
- `/equipment`
- `/enemies`
- Shared shell: Sidebar, Topbar, skill panels, range controls, localization
  messages.

The standalone `Kỹ năng` sidebar entry was removed. The `/skills` route,
skill data, calculations, and character skill links remain intact.

## Data and assets

Existing fields used:

- Localized `name`, `description`, `story`, `baseinfo`, `cv`.
- Rarity, level ranges, break ranges, counts, linked hero.
- `assets.staticSrc`, `assets.animatedSrc`, `assets.subStaticSrc`,
  `assets.subAnimatedSrc`.
- Skill `scaling.levels[].skillRateMil` and `skillRate2Mil`.

No original game data, IDs, keys, source files, or assets were modified.

## Placeholder mapping

All placeholders are square (`aspect-square`), dark industrial, bordered, and
use a category-specific icon and accent:

| Category | Icon | Accent |
| --- | --- | --- |
| Character | users | ember |
| Tidemark | layers | gold |
| Skill | sparkles | sky |
| Resonance | star | violet |
| Item | package | jade |
| Equipment | sword | jade |
| Enemy | skull | ember |

`placeholderFor()` returns the item placeholder for unknown categories. Real
images are always preferred; the placeholder appears when no image exists or an
image fails to load.

## Splash art

- Character and Tidemark detail pages now have a dominant artwork region
  separate from the information panel.
- Artwork uses responsive aspect ratios:
  - character: 4:3 mobile, 16:9 tablet, 21:9 desktop;
  - Tidemark: 4:3 mobile, 16:10 desktop.
- `object-contain` preserves the full artwork and focal point without
  stretching.
- The mode badge is hidden in hero presentation; missing artwork falls back to
  the square category placeholder.
- Animated WebP metadata is not flattened by this refactor.

## Skill descriptions

The source game tables have one generic `Skill.Description` key per skill and
level multipliers in `HeroTalentLevel`; they do **not** provide different prose
for each level.

A real pipeline defect was fixed: character skill groups were missing the
`description` field even though the skill record had it. `scripts/build-data.mjs`
now maps `localized(skill.Description)` into each skill group.

Validation with the rebuilt local data:

```text
Before fix: 65 missing skill description errors
After fix:   0 missing skill description errors
Levels:     264 multiplier rows
Level-specific prose rows: 0 (source data has none)
Warnings:   224, mostly missing EN translations and untranslated VI keys
Missing multiplier values: 0
```

`SkillPanel` now:

- shows a clear missing-data notice when scaling exists but no level-specific
  prose exists;
- shows `noData` instead of inventing a multiplier when a rate is null;
- keeps the verified level selector and multipliers;
- no longer displays data names, categories, raw IDs, or internal skill counts.

`scripts/validate-skill-descriptions.mjs` detects missing descriptions,
missing VI/EN localization references, duplicate skill IDs, invalid or duplicate
level mappings, level gaps, and missing multipliers. It does not fabricate text.

## Public information architecture

- Character and Tidemark detail pages no longer render raw JSON sections or
  Provenance panels.
- Database links, data names, internal IDs, and ID columns were removed from
  ordinary detail presentations.
- Raw tables and Admin/Data Inspector remain available for technical work.
- Character, Tidemark, Equipment, and Enemy list pages now use entity cards
  instead of internal-ID-first tables.

## Responsive behavior

- Mobile drawer: `min(88vw, 320px)` with desktop collapse widths preserved.
- Topbar height and spacing reduce below 640px.
- Character/Tidemark/Equipment/Enemy card grids start at one column and expand
  at `sm`, `xl`, and `2xl`.
- Breadcrumbs wrap and truncate.
- Tables retain their horizontal-scroll wrapper.
- Range controls use a taller native input for touch.

No horizontal page overflow was introduced in the production build; exact
360/375/390/430px browser emulation was not available in Termux.

## Tests

- `svelte-check` with a runtime-only `rootDirs` tsconfig: **0 errors, 0 warnings**.
- `npm run build`: **PASS** (adapter-node).
- Temporary production server route smoke: home, characters, character detail,
  tide-scars, tide-scar detail, equipment, items, enemies, story, database,
  skills, admin redirect, admin login, splash WebP: **all expected responses**.
- `npm run data:build`: **PASS**.
- `npm run data:validate`: **PASS**, 2 known warnings.
- `node --test tests/entity-display.test.mjs`: **2 passed**.
- `npm run test:crowdin`: **7 passed**.

The standard `npm run check` command in the linked worktree lacks SvelteKit's
generated rootDirs tsconfig; a runtime-only tsconfig was used for the same
svelte-check with zero errors.

## Remaining work

- Exact mobile viewport/browser QA on Android is still required.
- Items and Skills list pages still contain dense table-oriented internal
  metadata and should receive a follow-up card/detail cleanup.
- Level-specific skill prose cannot be completed until a verified source exists.
- EN translation coverage is incomplete in Crowdin.
- No screenshot/video reference files were available in the repository.
