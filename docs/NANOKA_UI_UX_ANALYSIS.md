# Nanoka UI/UX reference analysis

Reference: <https://hsr.nanoka.cc/>  
Date: 2026-12-07

## Method and limits

This analysis is based on the public HTML shell, the public CSS bundles, and the
route JavaScript bundles for the home, character catalog, and version-diff
pages. The site is a client-rendered SvelteKit application, so the fetched HTML
contains the app shell and inlined data rather than the rendered page.

No browser automation or screenshot capture was available. Statements about
layout, color, typography, and interaction therefore come from the shipped
tokens, markup, and component code, not from a visual pixel review. This is
enough to assess information architecture and design-system decisions, but not
to judge final visual polish, real animation smoothness, or mobile ergonomics by
eye.

The 14 points below are the analysis framework used for this review.

---

## 1. Product positioning and information architecture

**Observed:** The site positions itself as a "feature-rich game database" for
Honkai: Star Rail. The primary navigation contains ten destinations:

`HSR / Home`, characters, light cones, relics, version diff, achievements,
items, monsters, endgame, and currency.

**Strengths**
- The navigation mirrors the game's own mental model: playable entities,
  equipment, collectibles, progression, and combat content are separate.
- A persistent icon rail makes every major database area reachable in one hop.
- The home page doubles as a hub, with quick access plus "newest" sections for
  several entity classes.

**Risks**
- Ten top-level items is a lot for a first-time user and for a narrow screen.
  The grouping is domain-correct but not task-prioritized.
- The shell exposes language, data version, and background-shadow controls in
  the same global region as navigation. That is powerful, but increases the
  number of controls competing with the primary journey.
- No global search field is visible in the shell code; search appears inside
  catalog pages. Cross-entity search may therefore be harder than it needs to
  be.

**Relevance to Scarlet Tide**
Keep our smaller, icon-led rail and mobile header. Do not expand to ten
destinations without a grouping model. A single global search entry point
would be a better investment than more top-level links.

## 2. Home dashboard hierarchy

**Observed:** The home route renders, in order:
1. a hero title,
2. latest-version and live-version cards,
3. quick-access cards for characters and light cones,
4. newest characters,
5. newest light cones,
6. relic sets with piece effects,
7. monsters,
8. items.

Each section has a heading and a "view all" style link. Cards use portrait or
square media wells, rarity treatments, and small metadata badges.

**Strengths**
- The page is an editorial dashboard, not a raw table dump.
- Version status is promoted above browsing, which is appropriate for a
  live-service game database.
- Reusing one card grammar across characters, light cones, relics, monsters,
  and items creates a coherent visual language.

**Risks**
- The page is long and section-heavy. Without strong anchors or a compact top
  summary, users may scroll past the content they need.
- "Newest" sections can dominate while stable reference content is pushed down.
- Repeated "quick access" labels and section actions add visual noise.

**Relevance to Scarlet Tide**
Our home page already has stat cards and featured entities. Adopt the
section-plus-card rhythm, but keep the top area shorter and make the first
screen answer "what changed?" and "where do I go?" before showing long rails.

## 3. Entity catalog structure

**Observed:** The character catalog is a route-addressable page with:
- a page title and search field,
- path, element, and rarity facets,
- an "all" choice for each facet,
- a reset action,
- active filter chips,
- a result count,
- a responsive card grid,
- URL query synchronization.

Character cards link to `/character/:id` and use a 3:4 media well with element
and path icons overlaid at the corners.

**Strengths**
- Catalog state is shareable and back-button friendly because it lives in the
  URL.
- Facets use icons plus labels, matching game vocabulary.
- The card is a compact entity summary: art, name, rarity, element, path.
- Sorting is deterministic: newest release first when available, then ID.

**Risks**
- Three stacked fieldsets plus a search field can consume most of a mobile
  viewport before the first result.
- No sort control is visible in the code; the ordering is an implementation
  decision, not a user choice.
- Search appears to match the display name only.

**Relevance to Scarlet Tide**
Adopt URL-backed filter state, active chips, and icon-plus-label facets. Add an
explicit sort control and consider collapsing facets on small screens.

## 4. Search and filtering interaction

**Observed:** The character page keeps `searchTerm`, `selectedPath`,
`selectedElement`, and `selectedRarity` in component state, restores them from
the URL on mount, and writes them back when they change. Filtering is
case-insensitive on the display name. The result count is exposed through an
`aria-live="polite"` region.

**Strengths**
- URL state is treated as the source of truth for navigation.
- The result count is announced to assistive technology.
- Active chips make it possible to see and remove applied filters.
- A single reset action clears the whole set.

**Risks**
- Every keystroke appears to update the URL; no debounce is visible.
- The filter stack has no disclosed "show more" behavior in the code.
- Empty-result handling is a separate branch, but the recovery path depends on
  the reset action being obvious.

**Relevance to Scarlet Tide**
Our filter bar already centralizes query updates. Borrow the `aria-live` result
count and the chip summary. Verify debounce and empty-state recovery in a real
browser.

## 5. Card, media, and badge system

**Details observed**
- Artwork uses `object-contain` inside dark media wells, preserving transparent
  character art rather than cropping it.
- Images are lazy-loaded, including icons and portraits.
- Hover states combine a small upward translation with a slight image scale.
- Rarity is expressed through a card class plus a star count.
- Element, path, and monster weakness icons are overlaid rather than placed in
  a separate metadata row.

**Strengths**
- One card grammar scales from characters to light cones, relics, monsters, and
  items.
- Overlay badges keep the media area dominant.
- Rarity and type are visible before opening a detail page.

**Risks**
- Hover-only affordances do not exist on touch devices.
- Fixed minimum heights for two-line names help alignment but can waste space
  for short names.
- Overlaid icons at small sizes may become hard to distinguish without labels.

**Relevance to Scarlet Tide**
Our `EntityCard`/`EntityGrid` direction is compatible. Keep the media-first
card, but ensure focus-visible states and touch equivalents, and prefer labeled
badges where an icon alone is ambiguous.

## 6. Entity detail and data density

**Observed:** Entity links are ID-based (`/character/:id`, `/monster/:id`,
`/item/:id`, and so on). The diff route shows the level of detail the site is
willing to expose: entity and section axes, change groups, per-field before and
after values, level and superimposition sliders, and expandable context blocks.

**Strengths**
- Detail pages are addressable and linkable.
- The data model is exposed at field level rather than hidden behind prose.
- Nested or variant data is grouped instead of flattened into one list.

**Risks**
- Deeply nested game data can become an undifferentiated wall of key/value
  pairs.
- Without strong section navigation, users may not know what a detail page
  contains.

**Relevance to Scarlet Tide**
Our detail pages already use tabs and provenance panels. Keep section-level
navigation, and treat raw fields as a secondary layer behind readable summaries.

## 7. Typography

**Observed**
- Display: `Sora`, weights 500/700/800.
- CJK fallback: `Noto Sans JP/KR/SC/TC`, weights 400/500/700.
- Monospace: system UI monospace for numeric and raw data.
- Page titles use `clamp()` for responsive sizing; many labels use uppercase,
  letter-spaced microcopy.

**Strengths**
- Clear separation between editorial display text, CJK body text, and raw data.
- CJK fallbacks are explicit per language rather than one generic sans-serif.
- Responsive title sizing avoids a second breakpoint-specific title component.

**Risks**
- Loading five Noto families plus Sora from Google Fonts is a substantial
  network and render-blocking cost.
- Mixed Latin display and CJK fallback can produce inconsistent weight and
  metrics.
- Uppercase, letter-spaced labels are used often; at small sizes this can reduce
  readability.

**Relevance to Scarlet Tide**
Our Archivo Black display face and Noto-style CJK fallback follow the same
strategy. Self-host and subset fonts where possible; keep raw data monospace and
reserve uppercase microcopy for true labels.

## 8. Color, contrast, and status language

**Observed tokens**
- Canvas and shell: near-black violet.
- Sidebar: slightly lighter violet-black.
- Surface and surface-soft: violet steps.
- Accent: violet; accent-alt: pink.
- Text: near-white, slate-300, slate-400.
- Status: emerald (current), rose (hard), amber (unknown), sky (upcoming),
  slate (past).
- Borders: white at low alpha.

**Strengths**
- The palette is cohesive and recognizably game-database, not generic SaaS.
- Status colors are semantic and reused across diff and progression views.
- Alpha borders create hierarchy without adding new hues.

**Risks**
- Status meaning is often carried by color alone.
- Slate-400 body text on a dark violet surface may be low-contrast for long
  reading.
- Many translucent borders can collapse into visual noise at high density.

**Relevance to Scarlet Tide**
Our jade/gold/ember semantics are similar. Keep the dark, low-chroma base, but
add icons or text to every status and verify contrast for muted body text.

## 9. Spacing, radius, and layout grid

**Observed tokens**
- Spacing scale starts at 4px increments.
- Control height: 2.75rem (44px), increasing to 3rem at larger breakpoints.
- Radii: 0.625rem for controls/media, 0.875rem for surfaces.
- Sidebar: 5rem.
- Mobile header: 3.75rem.
- Content widths: 1280px default, 1600px wide.
- Gutters: 3/5/6 spacing steps by breakpoint.

**Strengths**
- Touch targets meet the 44px minimum.
- Radius and control-height tokens keep a large component surface consistent.
- A narrow icon rail plus a wide content area is an efficient desktop pattern.

**Risks**
- A 1600px content width can make prose and metadata lines too long.
- 44px controls are good for touch but expensive in dense filter panels.
- The sidebar offset appears in detail-tab positioning; layout coupling like this
  can be fragile at unusual viewport widths.

**Relevance to Scarlet Tide**
Our layout tokens are already in this family. Adopt the explicit control-height
token, but cap readable text columns independently of the wide data container.

## 10. Responsive and mobile behavior

**Observed breakpoints:** 40rem, 48rem, 64rem, 80rem, 96rem, plus 640px,
1024px, 1280px, and 1536px in generated utilities.

**Responsive choices in code**
- Icon rail on desktop; mobile header at the small breakpoint.
- Filter controls grow from 44px to 48px.
- The diff page renders a combined view below `lg` and a two-column before/after
  view at `lg` and above.
- Detail tabs account for the sidebar width on desktop.

**Strengths**
- The diff view does not force a two-column comparison onto a phone.
- Touch target sizes are deliberate.
- Navigation changes are structural, not just compressed.

**Risks**
- Ten navigation items in a mobile header or drawer can be hard to scan.
- Filter stacks may push results far below the fold.
- The HTML sets `lang="en"` and only updates it after hydration.

**Relevance to Scarlet Tide**
We already use a mobile header and desktop rail. Copy the "combined on mobile,
split on desktop" diff pattern, not the ten-item navigation.

## 11. Loading, error, and empty states

**Observed**
- The HTML shell includes a centered animated loading bar.
- Route components expose `loading` and `error` props and render raw error
  messages from failed data fetches.
- Catalogs use a live result count and a separate empty branch.
- The diff page has a dedicated empty bundle when versions are equal or data is
  unavailable.

**Strengths**
- There is a loading state before hydration.
- Errors are surfaced rather than swallowed.
- Empty catalogs and equal-version diffs are handled as distinct states.

**Risks**
- A single app-shell spinner can flash on fast navigations.
- Raw `error.message` text is not a recovery experience; there is no retry or
  fallback link in the observed code.
- The shell has no skeletons, so content layout may jump after hydration.

**Relevance to Scarlet Tide**
Our `LoadingState` and `ErrorState` components are the right direction. Add a
retry action and keep empty-state copy distinct from error copy.

## 12. Motion and accessibility

**Observed**
- Motion durations: 150–160ms with standard easing.
- `prefers-reduced-motion: reduce` is handled in the stylesheet.
- Cards use hover translation and image scale.
- Filters are real `fieldset`/`legend` groups.
- Results use `aria-live="polite"`.
- Images carry alt text; some decorative icons use empty alt text.
- Details use native `summary` elements.
- A focus-ring token exists.

**Strengths**
- Reduced-motion support is present at the design-token level.
- Native semantics are used for filters and disclosures.
- Icon buttons generally have alt text or aria labels in the inspected code.

**Risks**
- Hover motion is not mirrored by a touch affordance.
- Status colors in diffs have no textual equivalent in the observed markup.
- The client-only shell delays document language correctness until hydration.
- Focus-visible behavior on cards is not evident from the card markup alone.

**Relevance to Scarlet Tide**
Keep reduced-motion handling in `SplashArt` and global CSS. Add explicit
focus-visible styles for every interactive card and pair diff colors with
added/removed labels.

## 13. Localization and content model

**Observed**
- Locale is stored in `localStorage` and mirrored into a Svelte store.
- `document.documentElement.lang` is updated after mount.
- Data contains English, Chinese, Japanese, and Korean fields for many entities.
- CJK font fallbacks are selected per locale.
- A data-version selector appears alongside language and background controls.
- Text interpolation handles game markup and placeholder parameters.

**Strengths**
- Multilingual support is first-class, not an afterthought.
- Data-version switching acknowledges that game databases are snapshots.
- Markup-rich game strings are normalized before display.

**Risks**
- SSR emits `lang="en"` for every route; crawlers and assistive technology see
  the wrong language until hydration.
- Translation provenance is not visible at the point of use.
- Mixed-language fallback is common but not clearly labeled in the UI.
- The locale control is a global preference, not a route segment, so shared URLs
  do not preserve language.

**Relevance to Scarlet Tide**
We already have a richer provenance model and VI/ZH/EN display fallbacks. Keep
provenance visible, and consider locale-bearing URLs if shareability matters.

## 14. Performance, SEO, monetization, and trust

**Observed**
- Client-rendered SvelteKit shell with a large inlined data payload; the home
  HTML response is about 1.16 MB before assets.
- Many modulepreload links for shared chunks.
- Google Fonts stylesheet from five families.
- AdSense script, ad units, and Cloudflare Insights beacon.
- Images are lazy-loaded; route data is preloaded on hover.
- `<title>` and meta descriptions are generic (`nanoka.cc`, "Feature-rich game
  database made for players.") on the inspected routes.
- Brand is `nanoka.cc`; owner is shown as HoYoverse in the navigation shell.

**Strengths**
- Static assets are CDN-served from `static.nanoka.cc`.
- SvelteKit preloading makes subsequent client navigation fast.
- Ads are hidden until filled, reducing empty ad boxes.
- The dark shell avoids a white flash for a dark product.

**Risks**
- A megabyte-scale inline payload plus multiple webfonts plus third-party ads is
  a heavy first load, especially on mobile.
- Generic route titles and descriptions weaken search and social previews.
- Client-only rendering limits crawlable content and can produce poor
  first-paint/CLS behavior.
- Ads and analytics add third-party trust and privacy obligations.
- No privacy or terms links were visible in the inspected shell.

**Relevance to Scarlet Tide**
Do not copy the client-only payload model. Keep SvelteKit SSR, route-specific
titles, a small initial data surface, self-hosted/subset fonts, and no ads unless
explicitly approved. Our ETag/static asset path is already more conservative.

---

## Summary for Scarlet Tide

### Adopt
- Icon-plus-label facets, active filter chips, URL-synced catalog state, and an
  `aria-live` result count.
- A combined-on-mobile / split-on-desktop version diff, with grouped changes,
  before/after modes, and context-only rows separated from real changes.
- Tokenized dark surfaces, semantic status colors, 44px minimum controls, and
  an explicit reduced-motion path.
- Media-first entity cards with transparent artwork preserved and lazy loading.
- A persistent icon rail plus a mobile header.

### Adapt
- Use three to six top-level destinations, not ten.
- Keep the card grammar but add touch and focus-visible equivalents for hover.
- Keep CJK fallbacks but self-host and subset fonts.
- Keep data-version awareness without putting every global control in the nav.

### Avoid
- Client-only rendering with a megabyte-scale inline payload.
- Generic route titles and meta descriptions.
- Five unsubsetted Google font families.
- Color-only diff status.
- Raw error messages without recovery actions.
- Ads or third-party analytics without an explicit product decision.

This analysis is a reference input, not an authorization to redesign. Any
large-scale visual change should still be scoped and verified against the
existing ZeroERA direction.
