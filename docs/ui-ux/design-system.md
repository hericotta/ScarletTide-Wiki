# ZeroERA Design System

Version: `DS-20261209-01` · Source of truth for tokens: `src/app.css` · Brand authority: official ZeroERA snapshot `EI/ei_dsp_1796739340630.html`.

## 1. Principles

1. **ZeroERA first.** The wiki should read as part of the ZeroERA universe: dark, cinematic, crimson-accented, with cream text and restrained surfaces.
2. **Content over chrome.** Public pages show game-facing information. Raw JSON, provenance, source tables and internal IDs belong in API/admin/debug contexts.
3. **Progressive disclosure.** A detail page should answer “who/what is this?” first, then expose skills, progression, relationships and story in layers.
4. **One component, one job.** Prefer shared components over one-off route markup.
5. **Evidence before redesign.** A component is not changed again without a QA failure, a reference-backed usability reason or an approved backlog item.
6. **Responsive by construction.** Mobile is a first-class layout, not a squeezed desktop.

## 2. Brand palette

Derived from the official ZeroERA HTML snapshot and cross-checked against `src/app.css`.

### Official brand anchors

| Token | Value | Use |
| --- | --- | --- |
| Cream text | `#F6ECE3` | Primary light text, warm surface text |
| Neutral dark | `#383838` | Neutral brand dark |
| Crimson | `#D6284B` | Primary brand accent |
| Crimson deep | `#C41D3B` | Strong accent / buttons |
| Crimson bright | `#E2334F` | Hover / highlight |
| Navy deep | `#0D164A` | Deep brand surface |
| Navy | `#131B50` | Brand layer |
| Navy mid | `#262B60` | Brand layer |
| **Ember 300 (verified)** | **`#FF5A74`** | Accent text, active highlights |

> **Verified correction:** `ember-300` is `#FF5A74`. The previous production value `#F05A73` is incorrect and must not be reintroduced. Do not “round” this value.

### App tokens (current `src/app.css`)

| Group | Tokens |
| --- | --- |
| Ink surfaces | `ink-950 #0D0F14`, `ink-900 #1B1B1D`, `ink-850 #202126`, `ink-800 #26262A`, `ink-700 #34343A`, `ink-600 #4A4A50` |
| Ink text | `ink-500 #6C6965`, `ink-400 #8C8985`, `ink-300 #A9A6A2`, `ink-200 #D4D4D4`, `ink-100 #F6ECE3` |
| Ember | `ember-500 #C41D3B`, `ember-400 #E2334F`, `ember-300 #FF5A74`, `ember-600 #8F142B` |
| Supporting | `gold-500 #D4D4D4`, `gold-400 #F6ECE3`, `gold-300 #FFFFFF`, `jade-500 #6F8F83`, `jade-400 #8FB3A5`, `sky-500 #6F8496`, `violet-500 #8B819A` |
| ZeroERA aliases | `zr-bg-dark`, `zr-bg-primary`, `zr-bg-light`, `zr-accent`, `zr-accent-bright`, `zr-accent-deep`, `zr-text-light`, `zr-text-white`, `zr-text-dark`, `zr-text-muted`, `zr-border-light` |

`gold-*` and `jade-*` are supporting wiki accents, not official ZeroERA brand colours. Do not describe them as official.

## 3. Typography

| Role | Stack | Notes |
| --- | --- | --- |
| Display | `Archivo Black`, `Noto Sans`, system fallback | Official display voice is `'ZR Noto Black', 'Archivo Black'`; Archivo Black is the available implementation. |
| Body | `Noto Sans`, `Inter`, system | Keep line length readable; use `text-wrap: pretty` for prose. |
| CJK | `Noto Sans SC` / `Noto Sans JP` | Locale-aware via `html:lang(...)`. |
| Mono | `JetBrains Mono`, `SFMono-Regular`, monospace | Tables and numeric data only; not for public metadata chips. |

Rules:

- One `h1` per page.
- Display face for `h1`/`.font-display`; body face for everything else.
- Do not use all-caps for long labels; use uppercase only for micro-labels.
- Minimum readable public size: 11px for metadata, 13px for body copy, 12px for table cells where space is tight.

## 4. Spacing, radius, borders and shadows

- Spacing scale: Tailwind 4px base (`1 = 4px`, `2 = 8px`, `3 = 12px`, `4 = 16px`, `5 = 20px`, `6 = 24px`, `8 = 32px`).
- Page rhythm: 16px mobile gutters, 24–32px desktop; sections separated by 16–24px.
- Panel radius: `--radius-panel: 0.5rem`.
- Card radius: `--radius-card: 0.5rem`.
- Controls: `rounded-md` (6px) for inputs/buttons; `rounded` (4px) for chips.
- Borders: 1px. Default `ink-700/80`; emphasis `ember-500/40`, `gold-500/40`, `jade-500/40`.
- Shadows: `--shadow-panel`, `--shadow-card`, `--shadow-nav`; do not invent one-off shadows.

## 5. Surfaces and elevation

| Surface | Class | Use |
| --- | --- | --- |
| Page | body gradient | Global background |
| Panel | `.panel` | Primary content containers |
| Flat panel | `.panel-flat` | Nested groups, cards, tables |
| Chip | `.chip` + tone | Compact metadata |
| Table wrap | `.table-wrap` | Horizontally scrollable data |

Elevation is expressed by border + background + shadow, not by stacking many shadows.

## 6. Components

### Entity card

- 3:4 portrait for characters; square for items/equipment.
- Fixed media aspect, `object-cover` with top positioning for portraits.
- Title truncates to one line; summary is clamped.
- Optional rarity badge at top-left; meta chips at bottom.
- Whole card is a single link; no nested interactive elements.
- Mobile character grid: three columns.

### Stat list

- Row-oriented label/value list.
- Label left, value right, tabular numerals.
- Divider between rows.
- Tone: default, accent (`ember-300`), muted.

### Skill panel

- 44 × 44 px icon slot (`h-11 w-11`) with placeholder when the real asset is unavailable.
- Title/type chip, skill name link, level range, rate readout.
- Accordion-style disclosure for parameters.
- Do not stretch the icon to fill the row.

### Detail tabs / section bar

- Horizontal, scrollable on small screens.
- Sticky under the topbar where used.
- Active item uses the ember fill; inactive items are muted and hover to ink-200.
- Minimum target 44px high.
- `SectionTabs` implements `role="tablist"` / `role="tab"` / `role="tabpanel"`, `aria-selected`, `aria-controls`, roving `tabindex`, ArrowLeft/Right/Home/End keys and hash deep links.
- Tabs are rendered after client mount. Without JavaScript all panels stay visible; with JavaScript inactive panels are hidden. This preserves content for no-JS readers while giving JS users the tab pattern.
- `AnchorTabs` remains available for simple in-page section navigation where panels are not being switched.

### Splash art

- `figure` with fixed aspect and `object-contain` for art.
- Shows animated source when available and motion is allowed; falls back to still.
- Optional explicit mode toggle when both sources exist.
- Never fabricate an asset; placeholder is labelled.

### Accordion

- Native `<details>/<summary>` where possible.
- Summary has a visible label and chevron rotation.
- Content is inside the same panel; no nested focus traps.

### Detail breadcrumb

- `DetailBreadcrumb` is the shared landmark: `nav[aria-label="Breadcrumb"]`.
- Items are ordered; the last item is `aria-current="page"`.
- Non-last items without an `href` remain plain text rather than falsely claiming current-page state.
- Back links use the normal muted link treatment; separators are decorative chevrons.
- Do not duplicate raw `<nav>` breadcrumb markup in a new detail route.

### Detail header

- `DetailHeader` owns the public detail identity block: one `h1`, optional ZH fallback chip, optional kicker, typed chips and optional description.
- Chip tones: `default`, `ember`, `gold`, `jade`, `missing`; chips may carry a `title` for translation provenance.
- Do not duplicate the H1 outside the header. Media-first heroes (characters, tidemarks) may keep their own hero composition.
- The header is layout-neutral: the route supplies the panel/padding, not the component.
- Story/equipment/skill/items are covered by `DET-013`.

### Global search

- Lives in the application topbar on every route (`GlobalSearch.svelte`) and opens a modal dialog; the trigger is an anchor to `/search`, which remains the no-JS fallback and the full-results page.
- Open by click, `Ctrl/Cmd+K`, or `/` (when focus is not in an editable control); close by Escape, backdrop click, or selecting a result. Focus moves to the input on open and returns to the previously focused element on close.
- Keyboard: `ArrowUp`/`ArrowDown` move between results, `Home`/`End` jump to first/last, `Enter` in the input opens the full `/search` page for the query.
- Results are grouped by entity type with localized type labels (`typeLabel`/`typeTone`), a type icon, localized title, subtitle and a short text excerpt. No fabricated imagery or metadata.
- States: debounced loading (250ms, previous request aborted), explicit empty state, and error state with retry. Query and result counts are announced via an `aria-live` status region.
- Data comes from `GET /api/search?q=…`, a thin wrapper over the existing server `search()` index (max 5 items per type, 40 items total, non-public paths filtered out). Search semantics, ranking and index are unchanged.
- At mobile widths the trigger collapses to an icon button; the dialog is capped at `min(92vw, 760px)` and `82dvh` and must never overflow the viewport.

### Semantic presentation

- Internal data is never presentation: raw ids, enum tokens, TextMap keys, field names and internal comments must not reach public UI. Flow is Raw Data → Semantic Mapping → Localization → Formatting → UI.
- Attribute names/units resolve through `src/lib/attribute-registry.ts` (`attributeForField`/`attributeForType`); coded values through `src/lib/enum-display.ts`. Components must not hand-format ids, permille values or enum tokens.
- Units convert exactly once in `formatTypedValue`: permille (‰) ÷10 → `%` with trimmed zeros, ratio ×100 → `%`, flat values never convert. The `‰` symbol does not appear in the UI.
- Numbers use locale-aware grouping (`formatNumber(value, locale)`); birthdays use `formatBirthday(raw, locale)` (month/day only, no invented year, no timezone shift).
- Unverified mappings (no source-backed id→name binding) render an explicit localized fallback ("Unverified …") — never a guessed name. Registry evidence and blocked sets: `docs/localization/attribute-registry.md`, `docs/localization/enum-mapping-registry.md`.
- The localization resolver (`t()`) never renders an internal key: missing translations degrade locale → en → vi → localized generic. Ordinary headers/placeholders must not name source tables or internal fields (e.g. no "DataName", no table names in page descriptions); the verbatim raw browser (`/database`, `/api/raw`) is the explicitly labelled advanced-inspection area.

### Filters

- Search first, then the most useful facets, then sort.
- Always provide reset.
- Keep active filters visible as removable chips.
- On mobile, allow wrapping; never force horizontal scrolling for the primary form.

### Empty and loading states

- Empty: icon, short title, one sentence of guidance.
- Loading: skeleton or short labelled state; never a blank panel.
- Error: what failed, what to try, and a retry when safe.

## 7. Interaction states

Every interactive component should define:

- default
- hover
- focus-visible (`2px` ember outline, offset 2px)
- active/pressed
- selected (tabs, filters)
- disabled
- loading where the action is asynchronous

Do not rely on colour alone; pair state with text, icon or `aria-*`.

## 8. Responsive breakpoints

Tailwind defaults used by the app:

| Name | Width | Primary use |
| --- | --- | --- |
| base | 0–639 | Mobile, three-column character grid |
| `sm` | ≥640 | Two-column details, larger controls |
| `md` | ≥768 | Tablet grids |
| `lg` | ≥1024 | Sidebar + content layout |
| `xl` | ≥1280 | Dense grids |
| `2xl` | ≥1536 | Maximum card density |

Representative QA viewports: 360×800, 390×844, 768×1024, 1366×768, 1440×900.

Rules:

- No horizontal page overflow at any representative viewport.
- Tables scroll inside `.table-wrap`, never the whole page.
- Tap targets ≥44px on mobile.
- Sticky elements must not cover the focused element.

## 9. Image and asset rules

| Context | Ratio | Fit |
| --- | --- | --- |
| Character card | 3:4 | cover, top |
| Character splash | 4:3 → 16:9 → 21:9 responsive | contain |
| Equipment/item card | 1:1 | cover/contain as appropriate |
| Tidemark splash | 4:3 / 16:10 | contain |
| Skill icon | 1:1, 44×44 | contain |

- Always provide `alt` that describes the entity, not the file name.
- `loading="lazy"` except the hero; hero uses eager + high fetch priority.
- Broken image → placeholder, never an empty hole.
- Do not expose file names or storage keys in the public UI.

## 10. Accessibility contract

- One `h1`; headings in order.
- Every interactive control has an accessible name.
- Images have `alt` (decorative images use `alt=""` plus `aria-hidden` where appropriate).
- No duplicate `id`s.
- Focus visible and not obscured.
- Colour contrast: aim for WCAG AA for body text; verify with tooling when available.
- Respect `prefers-reduced-motion`; splash falls back to still.
- Tables have headers; range inputs have labels.
- Do not use `title` as the only label.

## 11. Do / Don't

**Do**

- Use ZeroERA cream/crimson/navy anchors.
- Use `.panel`, `.chip`, `.btn`, `.input`, `.select` before writing one-off classes.
- Keep public metadata game-facing.
- Verify at 360px before calling a layout responsive.
- Add a regression test for every confirmed UI defect.

**Don't**

- Don't copy Nanoka/Gachabase/Lunaris palettes or layouts mechanically.
- Don't expose raw JSON, provenance, source tables or internal IDs in public detail pages.
- Don't reintroduce `#F05A73` for `ember-300`.
- Don't hide a broken asset behind an unlabelled empty box.
- Don't claim a viewport or accessibility check passed without evidence.

## 12. Change log

| Date | Change | Reason |
| --- | --- | --- |
| 2026-12-09 | Documented verified `ember-300 = #FF5A74` | Official token correction |
| 2026-12-09 | Public detail pages: raw JSON/provenance removed | P0 UI/UX audit |
| 2026-12-09 | Added 3:4 portrait and three-column mobile character rules | Existing implementation + Nanoka reference |
| 2026-12-09 | Added 44px skill icon rule | Nanoka/reference consistency |
| 2026-12-09 | Added responsive QA viewports | Visual QA requirements |
| 2026-12-09 | Added Global Search shell dialog contract (`Ctrl/Cmd+K`, grouped results, `/api/search`) | UX-012 shell-level command search |
| 2026-12-09 | Added semantic presentation contract (attribute/enum registries, permille→percent, locale birthdays) | UX-020 global presentation audit |
| 2026-12-09 | Localization resolver never renders internal keys; ordinary copy must not name source tables/fields; raw browser explicitly labelled advanced inspection | UX-021 human-centered presentation pipeline |
| 2026-12-10 | Sidebar footer shows localized data-updated timestamp from `meta.generatedAt` (hidden when invalid) | UX-013 data freshness |
