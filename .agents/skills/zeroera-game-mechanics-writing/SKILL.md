---
name: zeroera-game-mechanics-writing
description: Writes precise, professional game-mechanics descriptions for ZeroERA skills, buffs, debuffs and combat effects with correct conditions, targets, durations, stacking and numbers. Use whenever a string describes what an ability does, and when transferable conventions from Genshin Impact or Honkai - Star Rail descriptions apply.
---

# ZeroERA Game Mechanics Writing

## Scope and activation

Activate for skill descriptions, buff/debuff effects, talent text, enemy skills, and any string containing damage, healing, shields, DoT, energy, cooldown, resistance, CRIT, elemental effects, summons, stacks or trigger conditions. Reference methodology (not copyrighted text) comes from `docs/localization/intelligence/game-localization-reference-study.md`.

## Inputs

- Context brief + related game-table record (`data/normalized/skills.json`, `buffs.json`, `enemies.json`, …).
- Attribute semantics: `docs/localization/attribute-registry.md` (verified attr ids/units).
- Locale rules: `data/localization/intelligence/locale-profiles/<locale>.json`.

## Output contract

```json
{ "sourceKey": "…", "locale": "…", "candidate": "…",
  "mechanics": { "trigger": "…", "target": "…", "effect": "…", "duration": "…",
                 "stacks": "…", "internalCooldown": "…", "limitations": "…" },
  "numbers": [{ "source": "75%", "target": "75%", "kind": "damage-multiplier" }],
  "ambiguities": ["…"] }
```

## Workflow

1. Extract the mechanics frame from the source: trigger → target → effect → numbers → duration → stacks → limits.
2. Verify each numeric against source; never round or "fix" the source (report suspected source errors instead).
3. Choose one sentence pattern per surface and keep it consistent (imperative for UI effects, third person for tooltips).
4. Apply the HoYoverse-derived transferable conventions: keep condition before effect, name the target explicitly, state refresh/repeat behavior, keep percentages attached to what they multiply.
5. Mark any mechanic the source leaves ambiguous as `ambiguities`; do not invent values.
6. Re-read in the target language for natural phrasing without changing the mechanics frame.

## Quality criteria

- No reversed condition, no changed target, no changed percentage or duration (critical).
- Every number in target appears in source (and vice versa) with identical value.
- Buff/debuff names consistent with terminology registry.

## Failure handling

- Source is internally inconsistent (e.g. text vs table values): report both, block the number-dependent part, keep the rest.
- Unknown attribute id: use the attribute-registry fallback policy, never a guessed label.

## Dependencies

Requires `zeroera-translation-intelligence`; pairs with `zeroera-vietnamese-localization` / `zeroera-multilingual-localization`; validated by `zeroera-localization-lqa`.
