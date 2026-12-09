# Asset Gap: Skill Icons (UX-005)

Date: 2026-12-09 · Commit base: `bec1a28` · Status: **BLOCKED**

## Question

Can ZeroERA render real 44×44 skill icons instead of the generic skill placeholder?

## Evidence

| Check | Result |
| --- | --- |
| Local skill image files | Only `static/placeholders/skill.svg` |
| Asset manifest | 65 assets total, **0 verified**, categories only `characters/splash`, `misc/branding`, `misc/quarantine`, `tidemark/splash` |
| Skill records | 278 skills; **208** have `icon` and `icon2` names such as `SkillIcon_Rydon_Attack_1` / `SkillIconround_Rydon_Attack_1` |
| Mapping from icon name → file | **None found** in `static/`, the manifest or normalized data |
| Source art directory | Not present in this repository |

## Interpretation

The game data contains icon *identifiers*, not the icon images. There is no local file, R2 manifest entry or verified URL that maps `SkillIcon_Rydon_Attack_1` to a real image. Rendering a name as an image would be fabricated.

## Decision

- Keep the standard 44×44 slot and the labelled placeholder.
- Keep `aria-hidden="true"` on the decorative slot.
- Do **not** invent an asset mapping or fetch assets from an unapproved source.
- Re-open when the real skill icon assets (or an approved asset source) are supplied.

## Next action

If skill assets become available, map `icon` and `icon2` by exact filename first, then by normalized identifier, add them to the asset manifest, and extend the QA check from “44px slot exists” to “44px slot resolves a verified asset”.
