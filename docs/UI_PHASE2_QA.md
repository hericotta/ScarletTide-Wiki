# UI refinement phase 2 and QA status

Date: 2026-12-08
Branch: `dev/zeroera-hosting`

## Status summary

| Issue | Status | Notes |
| --- | --- | --- |
| Mobile viewport QA | **BLOCKED** | Playwright is not installed; no Android browser automation is available. |
| Screenshots at 360/375/390/430 | **BLOCKED** | No browser harness. Manual checklist provided below. |
| Horizontal overflow | **PARTIAL** | Layout uses single-column mobile grids and scroll-contained tables; not measured in a real browser. |
| Items page redesign | **PASS (implementation)** | Card grid, 1:1 placeholders, filters, sorting and both tabs preserved. |
| Skills page redesign | **PASS (implementation)** | Card grid with type, cooldown, description, ultimate and owners. |
| Skill description completion | **PARTIAL** | Pipeline defect fixed; level-specific prose is absent from the verified source. |
| Crowdin EN/VI audit | **PARTIAL** | Per-locale validator works; no downloaded Crowdin translation files exist locally. |
| Visual reference comparison | **BLOCKED** | No screenshot/video reference files are present in the repository. |
| Type checks and build | **PASS** | `svelte-check` 0 errors/0 warnings; adapter-node build passed. |
| Route smoke | **PASS** | All expected routes returned 200/303 as appropriate. |

## Items page

The Items page now uses responsive rectangular `EntityCard` components for both
the item-DB and source-item tabs. It preserves:

- existing item IDs and raw records;
- search;
- item/source filters;
- sorting;
- pagination;
- detail links;
- source relationships.

Cards show a localized name, category/type, description or source comment and
the 1:1 category placeholder when no image is available.

## Skills page

The Skills page now uses rectangular skill cards with:

- localized name;
- skill type and cooldown;
- description;
- ultimate marker;
- associated character chips.

The standalone Skills navigation item remains removed; the route and skill
detail links remain functional.

## Skill description audit

The skill validator now reports grouped results:

```text
characters:                 22
skills:                    175
multiplier rows:           264
level-description rows:      0
level descriptions missing: yes
missing multipliers:         0
errors:                      0
warnings:                  224
  MISSING_EN_DESCRIPTION:  175
  MISSING_VI_DESCRIPTION:   49
```

The missing level-description source is confirmed: the project has level
multipliers but no level-specific prose. The UI shows the verified generic
description, level multipliers and an explicit missing-data notice. No text was
fabricated.

The 175 missing English entries and 49 missing Vietnamese entries are
translation gaps, not missing source descriptions. Chinese source text is
preserved.

## Crowdin audit

The per-locale validator was run for `en` and `vi`:

```text
locales: 2
files: 12
valid: 0
untranslated: 12
invalid: 0
errors: 0
warnings: 0
```

Six mapped files are currently absent for each locale because no Crowdin
translation export has been downloaded into `data/crowdin/en` or
`data/crowdin/vi`. No empty value overwrote a valid translation.

## Manual mobile QA checklist

Run in a real Android browser or a browser emulator at each width:

- [ ] No horizontal page scroll at 360px.
- [ ] No horizontal page scroll at 375px.
- [ ] No horizontal page scroll at 390px.
- [ ] No horizontal page scroll at 430px.
- [ ] Sidebar drawer opens, closes, traps no focus, and fits within the viewport.
- [ ] Sticky header does not overlap content.
- [ ] Search field remains usable with the language selector.
- [ ] Character, Tidemark, Equipment and Enemy cards keep a readable image/text ratio.
- [ ] Long localized names wrap or truncate without clipping controls.
- [ ] Detail-page splash art preserves aspect ratio.
- [ ] Skill and item cards do not overflow their grid cells.
- [ ] Tables scroll inside their wrapper, not the page.
- [ ] Range sliders are touch-operable.
- [ ] Placeholder SVGs render for missing images.
- [ ] Broken remote images fall back without a layout jump.
- [ ] Loading and error states remain readable.

## Design consistency

The change keeps ZeroERA's dark industrial palette, Archivo Black display type,
ink surfaces, ember/gold/jade accents, consistent card radius and a single
placeholder language across nine entity categories. Nanoka remains a layout
reference only.

## Remaining dependencies

- Install/run Playwright or provide browser screenshots for viewport QA.
- Provide the UI reference screenshots or recording in a project directory.
- Complete EN/VI Crowdin downloads and translations.
- Complete R2 credentials and endpoint before upload.
