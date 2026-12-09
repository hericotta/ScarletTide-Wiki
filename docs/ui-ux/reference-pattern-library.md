# UI/UX Reference Pattern Library

A living catalogue. Each entry records the reference, the exact context, what was observed, the problem it solves, limits, the ZeroERA proposal, benefit, status and evidence. Status values: `IMPLEMENTED`, `PARTIAL`, `BACKLOG`, `REJECTED`.

| ID | Reference | Exact page/component | Observed behaviour | UX problem solved | Advantages / limits | ZeroERA implementation | Expected benefit | Status | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P-001 | Nanoka | Character detail tablist (`ui-character-detail-tabs`) | ARIA tablist with Overview/Story/Gallery, active state and roving tabindex | Long detail pages overwhelm readers | Strong semantics; needs panel content and keyboard handling | `SectionTabs`: ARIA tablist/tabpanel, roving tabindex, Arrow/Home/End, hash deep links; tabs appear after mount so no-JS keeps all panels visible | Faster scanning of a character | IMPLEMENTED | `ei_dsp_1796738794407.html`, `SectionTabs.svelte`, `DET-011` |
| P-002 | Nanoka | Skill parameter buttons | `aria-expanded`/`aria-controls`, summary visible before expansion | Dense skill numbers crowd the first read | Excellent progressive disclosure; requires stable IDs | Keep skill accordions and standardise the 44px icon slot | Less scrolling, clearer skill hierarchy | IMPLEMENTED | `ei_dsp_1796738794407.html`, `SkillPanel.svelte` |
| P-003 | Nanoka | Character list filters | Visible search, Path, Element, Rating, reset | Users need to narrow 100+ records quickly | Filters stay discoverable; can get tall on mobile | Keep filter bar but prioritise search + rarity + sort on small screens | Faster finding | PARTIAL | `ei_dsp_1796738785609.html` |
| P-004 | Nanoka | Character card | Portrait, name and star rating in a compact card | Users need identity and rarity at a glance | Simple and scannable; artwork dominates | 3:4 portrait cards, three columns on mobile, rarity badge | Consistent mobile browsing | IMPLEMENTED | `EntityCard.svelte`, `characters/+page.svelte` |
| P-005 | Nanoka | Section grouping on detail | Stats, voice, materials, skills, bonus, eidolons, recommended build | Mixed concerns become a wall of data | Clear mental model; may be too long if all open | Group character detail into Overview, Skills, Progression, Tidemarks, Story/Profile/Voice | Better information architecture | PARTIAL | `ei_dsp_1796738794407.html` |
| P-006 | Gachabase | Global category rail | Icon + label for every top-level category, grouped subnav | Large databases need stable orientation | Scales well; a rail can consume width | Keep ZeroERA sidebar grouped and collapsible on mobile | Faster navigation across modules | PARTIAL | `https://hsr.gachabase.net` |
| P-007 | Gachabase | Version diff links | Revision rows with “See Changes” links | Users need to know what changed between data versions | Great for data trust; raw revision IDs are noise to casual users | Show change summaries on a dedicated data/version surface, not on entity detail | Trust without clutter | BACKLOG | `https://hsr.gachabase.net` |
| P-008 | Lunaris | `Ctrl K` global search | Prominent command-search affordance | Users need one entry point across categories | Familiar pattern; requires keyboard handling and focus trap | Add a clear global search entry point in the shell; keep existing search route | Faster discovery | BACKLOG | `https://lunaris.moe` |
| P-009 | Lunaris | Data version + countdown | Version block with “next data update” countdown | Users cannot tell whether data is fresh | Communicates freshness; countdown can create false precision | Show data version and last update in a compact shell/footer block | Trust in data freshness | BACKLOG | `https://lunaris.moe` |
| P-010 | Lunaris | “What changed” diff cards | Old → new text with per-entity change counts | Users want the delta, not the whole dataset | High value for returning users; needs reliable diffs | Add a changelog page driven by normalized data versions | Return-visit value | BACKLOG | `https://lunaris.moe` |
| P-011 | Lunaris | “New in version” portrait row | Compact portraits with rarity and element/weapon icons | New content should be discoverable from home | Compact; relies on good assets | Add a home “new records” strip when a data version changes | Discoverability | BACKLOG | `https://lunaris.moe` |
| P-012 | ZeroERA Official | Brand surfaces | Cream text on dark neutral, crimson accents, navy depths, display type | The wiki must feel like ZeroERA, not a generic game DB | Strong identity; must not copy another site's palette | Keep `app.css` tokens aligned to the official palette; `ember-300 = #FF5A74` | Brand coherence | IMPLEMENTED | `ei_dsp_1796739340630.html`, `src/app.css` |
| P-013 | ZeroERA QA | Public entity detail pages | Raw JSON, provenance and source IDs were visible | Technical metadata crowds out game information | Useful for maintainers, harmful for readers | Remove from public detail; keep in API/admin; regression test absence | Cleaner, more readable pages | IMPLEMENTED | `qa/src/functional/details.mjs` (`DET-010`) |
| P-014 | ZeroERA QA | Production probe | DNS, routes, API, CSS/JS, latency and error classification | Availability failures were opaque | Separates app from tunnel failures; still not a long-term monitor | Keep read-only probes and report BLOCKED/DEGRADED honestly | Faster incident triage | IMPLEMENTED | `qa/src/production/probe.mjs` |
| P-015 | ZeroERA app audit | Entity detail breadcrumbs | Seven routes duplicated the same `<nav>` markup with inconsistent current-page semantics | Repeated markup drifts and weakens navigation accessibility | A shared component reduces drift; it cannot infer route labels | `DetailBreadcrumb` with `aria-label="Breadcrumb"`, one current page and optional back links | Consistent orientation across modules | IMPLEMENTED | `DetailBreadcrumb.svelte`, `DET-012` |

## Pattern selection rules

1. Use Nanoka for character-detail choreography, not its palette.
2. Use Gachabase for dense-data legibility and navigation depth.
3. Use Lunaris for discovery, freshness and change communication.
4. Use HoYolab only when it is actually inspectable; it is currently BLOCKED.
5. ZeroERA Official wins every brand conflict.

## Maintenance

Add one row per useful pattern. Never mark `IMPLEMENTED` without a file or QA test that proves it. If a pattern is rejected, keep the row and record why.
