---
name: zeroera-translation-review
description: Reviews ZeroERA translation candidates before any approval - compares source and target, detects semantic drift and unnatural language, explains corrections, assigns confidence and escalates uncertain or high-impact strings. Use when a candidate has LQA results and needs a human-style review verdict, or when deciding whether a replacement may enter the Crowdin workflow.
---

# ZeroERA Translation Review

## Scope and activation

Activate after `zeroera-localization-lqa`, before anything is submitted for approval. Review is a second, independent pass: re-read the source without assuming the candidate is correct.

## Inputs

- Candidate + LQA result + context brief.
- Defect inventory (`docs/localization/retranslation/vi-retranslation-inventory.md`) - affected strings are high-impact by default.
- Locale profile and terminology registry.

## Output contract

```json
{ "sourceKey": "…", "locale": "…", "decision": "accept-for-review|revise|escalate|reject",
  "confidence": 0.0,
  "drift": [{ "type": "omission|addition|reversal|register|terminology", "detail": "…" }],
  "corrections": [{ "before": "…", "after": "…", "reason": "…" }],
  "escalation": { "required": true, "to": "owner|native-reviewer", "reason": "…" } }
```

## Workflow

1. Read source alone; write the expected mechanics/meaning frame.
2. Read candidate alone; extract its frame.
3. Diff frames: drift types and severity. Check the target reads naturally without the source.
4. Compare against existing translation: decide "keep existing", "replace", or "ambiguous". Never overwrite human-approved text without an explicit replacement decision.
5. Assign confidence (0–1). Escalate when: critical mechanic, numeric change, character identity, placeholder, low-resource locale with no native evidence, or when LQA and reviewer disagree.
6. Produce a change report entry with before/after and reason.

## Quality criteria

- Every correction has a reason, not taste.
- Confidence calibrated: `>0.9` only when meaning and language are both verified.
- No approval is written to Crowdin by this skill; approval is an owner-authorized step.

## Failure handling

- Reviewer cannot evaluate the locale natively: decision `escalate` with reason `native-review-required`; still provide technical verdict.
- Conflicting LQA vs review: escalate rather than override silently.

## Dependencies

Requires `zeroera-localization-lqa`; final gate before Crowdin delivery per `docs/localization/intelligence/translation-methodology.md`.
