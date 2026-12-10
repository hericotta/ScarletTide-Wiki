---
name: zeroera-translation-intelligence
description: Understands ZeroERA source strings - original Chinese meaning, game context, entity relationships, translator intent - before any translation is written. Use when a localization task needs context discovery or semantic disambiguation for TextMap keys or game-table strings, when a Chinese string is ambiguous, or when deciding how an existing translation interpreted a source.
---

# ZeroERA Translation Intelligence

## Scope and activation

Activate before drafting any translation, or when asked "what does this string actually mean / where is it used / why was it translated that way". Covers TextMap keys (10,396) and game-table strings from `data/source/game-tables/`.

## Inputs

- Source TextMap: `data/source/StringCn_zh-Hans.textmap.json` (source of truth, never modified).
- Context index: `data/localization/intelligence/source-context/index.json` (key → normalized entity, file, id, path).
- Existing TM: `data/localization/intelligence/translation-memory/{en,vi}.jsonl` (origin labels: `crowdin-export-*`, `crowdin-xliff-vi`).
- Terminology observations: `data/localization/intelligence/terminology/zeroera-terms.json`.
- Related records: `data/normalized/*.json` (characters, skills, items, buffs, enemies, stages, recipes, story).

## Output contract

A context brief for the target key(s), JSON-compatible:

```json
{ "sourceKey": "DesRydon_Attack_1", "source": "…", "meaning": "…",
  "entity": { "category": "skills", "id": 1, "path": "/skills/1" },
  "relatedKeys": ["NameRydon_Attack_1"], "ambiguities": ["…"],
  "existing": { "en": "…", "vi": "…", "viOrigin": "crowdin-export-vi" },
  "intentNotes": "…", "confidence": "high|medium|low" }
```

Never output a translation in this skill; only the interpretation.

## Workflow

1. Look up the key in the source TextMap; record the exact Chinese text (do not normalize).
2. Look up the key in `source-context/index.json`. If absent, search normalized records for the same prefix family (e.g. `DesRydon_*`, `EquipName.*`).
3. Read the related entity record: stats, type, owner, equipment slot, stage, etc.
4. Pull existing EN and VI pairs from the TM by exact `sourceKey`; if none, by normalized-source match.
5. Resolve ambiguity: list every plausible reading of the Chinese and what evidence excludes/keeps each.
6. Mark confidence. If context is material but unavailable, return `blocked` with the exact missing file/API.

## Quality criteria

- Every claim cites a file path or key (no invented lore).
- Ambiguity list is non-empty when the Chinese is genuinely ambiguous; otherwise state why it is not.
- Existing translations are quoted, never assumed correct (13 approved VI strings are live-confirmed defective).

## Failure handling

- Missing normalized data: report `run npm run data:build` as the remedy.
- Missing TM pair: continue with context brief and set `existing: {}`.
- Conflicting context between tables: report both, do not pick silently.

## Dependencies

Feeds `zeroera-vietnamese-localization`, `zeroera-multilingual-localization`, `zeroera-game-mechanics-writing`, `zeroera-translation-review`.
