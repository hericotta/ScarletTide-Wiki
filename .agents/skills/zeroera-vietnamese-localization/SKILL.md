---
name: zeroera-vietnamese-localization
description: Writes and reviews Vietnamese for ZeroERA following the established translator methodology - grammar, terminology, register, character voice. Use when producing or evaluating vi translations, when deciding Vietnamese address terms, or when comparing a candidate against the existing Vietnamese corpus.
---

# ZeroERA Vietnamese Localization

## Scope and activation

Activate for any Vietnamese target text: new candidates, corrections of the 13 confirmed defects, or style review. The Vietnamese corpus (1,370 approved-style segments) is the primary voice reference.

## Inputs

- Context brief from `zeroera-translation-intelligence`.
- Style evidence: `data/localization/intelligence/vi-style-profile.json`, `docs/localization/intelligence/vietnamese-style-profile.md`, `vi-style-metrics.json`, `vi-terminology-observations.json`.
- Defect inventory: `docs/localization/retranslation/vi-retranslation-inventory.md` (13 live-confirmed defective approved strings).
- Locale rules: `data/localization/intelligence/locale-profiles/vi.json`.

## Output contract

```json
{ "sourceKey": "…", "locale": "vi", "candidate": "…",
  "terminology": [{ "term": "…", "rendering": "…", "source": "corpus|glossary|authored" }],
  "styleRulesApplied": ["VI-R01", "VI-R05"],
  "rejectedExisting": { "target": "…", "reason": "…" } ,
  "selfScore": { "semantic": 0, "mechanical": 0, "linguistic": 0, "terminology": 0, "technical": 0 },
  "confidence": "high|medium|low", "reviewNotes": "…" }
```

## Workflow

1. Load the context brief; never translate without it when context is material.
2. Reject any existing approved string listed in the defect inventory (VI-R01) and state the defect.
3. Choose terminology from the verified corpus first, observations second, authored rules third; record each choice.
4. Draft with native Vietnamese syntax (SVO, modifiers after nouns) and the register appropriate to the surface (UI vs narrative vs character voice).
5. Choose address terms per speaker relationship; the corpus mixes cậu/anh/bạn/mình, so never infer pronouns from frequency alone.
6. Self-check placeholders, digits, markup, Han-character remnants.
7. Score and set confidence; escalate when context is insufficient.

## Quality criteria

- Placeholders and numeric literals identical to source (critical).
- No confirmed-defective string reused.
- Terminology consistent with the corpus unless a documented reason overrides it.
- Natural Vietnamese read-aloud test: no Chinese-style word order.

## Examples

- Source `暴击伤害` in a stat chip → `Sát thương bạo kích` (consistent with corpus `Sát Thương Phép` compounds); do not mix `Tỷ lệ bạo kích` capitalization variants in one surface.
- The approved-but-defective `...phạm vi 1s...` for `11码` (range) must be corrected to a distance, not reused.

## Failure handling

- No corpus match and no glossary entry: use authored rules, lower confidence to `medium`, add `reviewNotes` with alternatives.
- Placeholder mismatch: return no candidate; report the technical failure.

## Dependencies

Requires `zeroera-translation-intelligence`; feeds `zeroera-localization-lqa` and `zeroera-translation-review`.
