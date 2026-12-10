---
name: zeroera-multilingual-localization
description: Translates ZeroERA strings directly from Simplified Chinese into any enabled Crowdin target language using that locale's own grammar, terminology and conventions - never a fixed English or Vietnamese pivot. Use for fr, de, it, ja, ko, pt-PT, ru, en, id, th (and vi when routed here), and when locale-specific adaptation or register decisions are needed.
---

# ZeroERA Multilingual Localization

## Scope and activation

Activate for any non-source locale task when the target list must be handled per-locale. The enabled list is dynamic and comes from the Crowdin project API / `data/localization/languages.json` (verified 2026-12-10: fr, de, it, ja, ko, pt-PT, ru, en, vi, id, th) - never hardcode it.

## Inputs

- Context brief from `zeroera-translation-intelligence` (Chinese source is the direct input).
- Locale profile: `data/localization/intelligence/locale-profiles/<locale>.json`.
- Terminology observations + TM: `data/localization/intelligence/{terminology,translation-memory}/`.
- Quality rules: `data/localization/intelligence/quality-rules/zeroera-quality-rules.json`.

## Output contract

```json
{ "sourceKey": "…", "locale": "…", "sourceLocale": "zh-CN", "candidate": "…",
  "pivotUsed": false, "terminology": [], "localeRulesApplied": [],
  "pluralCategory": "…|null", "confidence": "high|medium|low", "notes": "…" }
```

## Workflow

1. Confirm the locale is in the *current* enabled list (API/registry), not a remembered list.
2. Load the locale profile; note script, word order, register, punctuation, numeral rules.
3. Interpret the Chinese directly (context brief). Other-language translations (incl. VI/EN) are reference evidence, never the translation source.
4. Resolve terminology per locale; if a term has no verified rendering, translate compositionally and record it as a new proposal (never mark approved).
5. Draft in the locale's native structure - do not mirror Chinese or English clause order.
6. Apply plural categories declared for that locale by the project API.
7. Self-check technical rules, then score and set confidence.

## Quality criteria

- No pivot: every clause traceable to the Chinese source.
- Locale-appropriate register and terminology; no English Title Case in romance languages; no missing RU plural forms.
- Placeholders/digits/markup preserved.

## Failure handling

- Locale missing a profile: fall back to generic guidance, set `confidence: low`, and report the missing profile.
- No plural data: block plural-sensitive strings instead of guessing.
- Low confidence in a language you cannot evaluate well: still deliver candidate but mark `confidence: low` and require native review.

## Dependencies

Requires `zeroera-translation-intelligence` and `zeroera-terminology-governance`; feeds `zeroera-localization-lqa` / `zeroera-translation-review`.
