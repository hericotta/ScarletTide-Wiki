# UI/UX Reference Analysis

Cycle: `UIUX-20261209-01` · Base commit: `656a25a` · Locale used for inspection: English where available.

This document records what was actually inspected. It is not a screenshot gallery and it does not claim that a site was studied beyond the evidence below.

## 1. Method and evidence

- External pages were opened with the read-only web fetch tool; local Nanoka/ZeroERA snapshots were read directly from `/storage/emulated/0/Download/EI Source pages/` without modification.
- Rendered browser inspection was used for the ZeroERA app itself. Reference sites were not authenticated, crawled deeply or scraped at scale.
- No anti-bot or access control was bypassed.
- Local HTML snapshots are treated as evidence for layout/DOM patterns, not as a license to copy another project's visual identity.

## 2. Reference sources

| Reference | Strength studied | Evidence | Access status |
| --- | --- | --- | --- |
| Nanoka (`hsr.nanoka.cc`, `gi.nanoka.cc`) | Character database UX | Local snapshots: homepage, character list, character detail (Ellen), light-cone list/detail | **Inspected locally**; live fetch returned no inspectable body |
| Gachabase (`hsr.gachabase.net`, `gi.gachabase.net`) | Technical game data UX | Live homepage/changelog pages | **Inspected** |
| Lunaris (`lunaris.moe`) | Large-scale database UX | Live homepage | **Inspected** |
| HoYolab Wiki (`wiki.hoyolab.com/m/genshin`, `/m/hsr`) | Encyclopedia IA | Fetch returned no inspectable body | **BLOCKED** |
| ZeroERA Official | Brand identity | `EI/ei_dsp_1796739340630.html` (official React site snapshot) | **Inspected locally** |

### Local Nanoka files inspected

- `ei_dsp_1796736592783.html` — Nanoka home
- `ei_dsp_1796738785609.html` — Characters listing
- `ei_dsp_1796738794407.html` — Character detail (Ellen)
- `ei_dsp_1796738806231.html` — Light Cones listing
- `ei_dsp_1796738812685.html` — Light Cone detail

### Local ZeroERA official file inspected

- `ei_dsp_1796739340630.html` — official ZeroERA website, React 18 snapshot.

## 3. What each reference does well

### Nanoka — character database UX

Observed on the local snapshots:

- A compact global shell: language selector, data-version selector, quick-access shortcuts, then category navigation.
- Character listing uses one search field plus faceted filters (Path, Element, Rating) and a reset action. Filters are visible rather than hidden behind a modal.
- Character detail uses a hero block, then a real ARIA tablist:
  - `role="tablist"` with `aria-label="Character detail sections"`.
  - Tabs: Overview, Story, Gallery.
  - Active tab uses `aria-selected="true"` and roving `tabindex`.
- Detail sections expose only the next useful layer: Level, base stats, Voice Cast, Ascension Materials, Skill Materials, Combat Skills, Bonus Ability, Total Stat Bonus, Eidolons, Recommended Build.
- Skill parameters are collapsed behind buttons with `aria-expanded` and `aria-controls`; the summary is readable before expanding.
- Recommended builds are grouped by purpose (Light Cones, Teams, Gear) rather than dumped into one list.

**Use for ZeroERA:** section-level tabs, progressive disclosure, filters that show their state, grouped recommendations.

### Gachabase — technical game data UX

Observed live:

- A persistent category rail with icon + label for Characters, Light Cones/Weapons, Relics/Artifacts, Items, Tutorials and Archive.
- Category-specific subgroups instead of one flat menu.
- A changelog landing page with version filters and explicit diff links (`See Changes`) between revisions.
- Entity rows combine a thumbnail, name and a link to the diff view.
- Data version and revision identifiers are visible but de-emphasised in the footer of the navigation.

**Use for ZeroERA:** hierarchical navigation for large data sets, version/diff affordances, consistent icon+label vocabulary. Do not expose raw revision IDs in ordinary entity detail pages.

### Lunaris — large-scale database UX

Observed live:

- Global navigation with many categories (Characters, Weapons, Artifacts, Living Beings, Materials, Quest Log, Achievements, Banners, Events, Endgames, Runs, Namecards, Tutorials).
- A prominent `Ctrl K` search entry point.
- Data version block with a countdown to the next update.
- “New in version” cards with compact character portraits and rarity.
- An endgame schedule card group.
- A “What changed” section showing old → new text and change counts.
- Latest community runs with compact stats.

**Use for ZeroERA:** unified search entry point, data freshness display, a change summary, compact entity cards. Keep ZeroERA's own brand and information model.

### ZeroERA Official — brand identity

Observed from the official HTML snapshot:

- Cream/light text: `#f6ece3` (most frequent brand light).
- Neutral dark: `#383838`.
- Crimson family: `#d6284b`, `#c41d3b`, `#e2334f`, deep `#8f142b`-like values.
- Navy/deep surface family: `#262b60`, `#131b50`, `#0d164a`.
- Display typography: `'ZR Noto Black', 'Archivo Black', sans-serif`.
- Body/CJK stack includes `PingFang SC`, `Microsoft YaHei`, `Noto Sans SC`.
- The verified `ember-300` value is **`#FF5A74`**. The old `#F05A73` value is incorrect and must not be reintroduced.

**Use for ZeroERA:** this is the authority for palette, type voice and brand surfaces. Do not replace it with Nanoka/Gachabase/Lunaris palettes.

## 4. Reference hierarchy

| Need | Primary reference | Secondary |
| --- | --- | --- |
| Character journey and detail tabs | Nanoka | HoYolab (blocked) |
| Dense technical tables | Gachabase | Lunaris |
| Large-database navigation/search | Lunaris | Gachabase |
| Encyclopedia IA | HoYolab (blocked) | Lunaris |
| Brand, colour, type, surface | ZeroERA Official | none |

## 5. Problems in ZeroERA suggested by the comparison

- Public detail pages exposed raw JSON, provenance and internal IDs; reference sites keep those behind data/debug contexts.
- Character detail is a long single page with an anchor nav; the reference pattern is a smaller tab set plus progressive disclosure.
- Skill media is a placeholder; dimensions are present but asset mapping is incomplete.
- Listing pages lacked rarity badges until the current cycle fixed them.
- Navigation vocabulary is inconsistent between list, detail and sidebar contexts.
- The app has a data version model but does not foreground it on public pages.

## 6. Access limitations

- `hsr.nanoka.cc` and `gi.nanoka.cc` live pages returned no inspectable content to the fetch tool. Local snapshots were used instead.
- `wiki.hoyolab.com/m/genshin` and `/m/hsr` returned no inspectable content. **BLOCKED**; no claim is made about their current DOM.
- External pages were not tested at every breakpoint. Responsive claims for references are limited to what the returned markup showed.
- No reference site was modified.

## 7. Evidence index

- Local reference directory: `/storage/emulated/0/Download/EI Source pages/`
- ZeroERA official snapshot: `ei_dsp_1796739340630.html`
- Pattern catalogue: [reference-pattern-library.md](reference-pattern-library.md)
- Design tokens: [design-system.md](design-system.md)
- Improvement backlog: [improvement-backlog.md](improvement-backlog.md)
