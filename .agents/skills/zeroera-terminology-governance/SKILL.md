---
name: zeroera-terminology-governance
description: Maintains the single authoritative multilingual terminology system for ZeroERA - canonical source terms, approved renderings, alternates, context restrictions, disallowed translations and proper-noun policy - without inventing approvals. Use when adding or reviewing glossary entries, resolving term conflicts across languages, or deciding whether a rendering may be reused.
---

# ZeroERA Terminology Governance

## Scope and activation

Activate when a term must be added, changed, compared across locales, or when a translation decision depends on whether a rendering is canonical. The Crowdin glossary (id 749823, project 950551) is the authoritative approval store; repository files are observations and proposals only.

## Inputs

- `data/localization/intelligence/terminology/zeroera-terms.json` (sourced observations: `Enum.*` official strings, EN frequency phrases).
- Crowdin glossary via MCP (read-only by default): `list_glossary_terms` / `get_glossary` and related tools.
- TM files and locale profiles.
- Existing confirmed defects: `docs/localization/retranslation/vi-retranslation-inventory.md`.

## Term entry schema (repository proposal layer)

```json
{ "termId": "zeroera.attr.critDmg", "sourceTerm": "暴击伤害", "sourceKey": "Enum.AttrTypeCriDmgMil",
  "context": "character stat / equipment suit bonus",
  "renderings": { "en": { "value": "CRIT DMG", "status": "proposed", "evidence": "..." },
                  "vi": { "value": "Sát thương bạo kích", "status": "proposed", "evidence": "corpus" } },
  "alternates": ["…"], "disallowed": [{ "value": "…", "reason": "…" }],
  "properNoun": false, "history": [], "approvalSource": null }
```

`approvalSource` stays `null` unless the Crowdin glossary actually contains the approved entry (with its id). Never set `status: "approved"` yourself.

## Workflow

1. Identify the canonical source term (exact Chinese string + key family).
2. Gather evidence: source enum strings, EN/VI TM pairs, corpus frequency, existing glossary via MCP.
3. Propose renderings per locale with evidence and status `proposed` / `observed` / `rejected`.
4. Detect conflicts: same source term with multiple renderings, or same rendering for different concepts. Record both sides.
5. Apply context restriction when a term is polysemous (e.g. 攻击 = ATK stat vs "attack" action vs skill name).
6. Record history (append-only) and never delete a prior decision.
7. For changes to the *authoritative* glossary: produce a diff proposal; applying it requires explicit authorization.

## Quality criteria

- No invented approval; every rendering cites evidence.
- Disallowed entries have a concrete reason (e.g. confirmed defect, context collision).
- Proper nouns have an explicit policy (transliterate / keep Chinese / official Latin name) per locale.

## Failure handling

- Crowdin unavailable: continue with repository evidence; mark glossary state `UNVERIFIED`.
- Conflicting authoritative glossary entries: escalate, never overwrite one silently.

## Dependencies

Required by `zeroera-multilingual-localization`, `zeroera-vietnamese-localization`, `zeroera-translation-review`; validated by `zeroera-localization-lqa`.
