---
name: zeroera-localization-lqa
description: Independently validates ZeroERA translation candidates on three layers - semantic, linguistic and technical - using the machine-readable quality rules, scoring bands and critical-failure overrides. Use after any candidate is drafted, before review, or when asked to QA a localization file for placeholder, number, markup, terminology or completeness problems.
---

# ZeroERA Localization LQA

## Scope and activation

Activate on every candidate set before review. Passing one layer never implies passing another: technical PASS ≠ linguistic approval, linguistic PASS ≠ mechanical correctness.

## Inputs

- Candidate file(s) under `data/localization/candidates/<locale>/`.
- `data/localization/intelligence/quality-rules/zeroera-quality-rules.json` (TECH-001…009, LING-001…004, SEM-001…005, scoring weights/bands).
- Source TextMap + context brief + locale profile + terminology.
- QA harness patterns: `qa/src/functional/presentation.mjs` (site-level presentation regressions) and `scripts/localization/build-intelligence.mjs` (VI corpus evidence).

## Output contract

```json
{ "sourceKey": "…", "locale": "…",
  "layers": { "semantic": { "status": "PASS|FAIL", "findings": [] },
              "linguistic": { "status": "…", "findings": [] },
              "technical": { "status": "…", "findings": [] } },
  "scores": { "semanticAccuracy": 0, "mechanicalAccuracy": 0, "linguisticNaturalness": 0,
              "terminologyConsistency": 0, "technicalIntegrity": 0, "total": 0 },
  "band": "reject|revision|review|high-quality", "criticalFailures": [], "verdict": "…" }
```

## Workflow

1. Technical layer first (cheap, deterministic): placeholder sets, digit sequences, markup balance, Han characters in non-zh targets, source echo, empty target, JSON/UTF-8 validity, key preservation, plural categories per API.
2. Semantic layer: re-derive the mechanics frame from source; compare with candidate; check direction, conditions, targets, durations, percentages, identity.
3. Linguistic layer: native grammar, register, glossary consistency, readability.
4. Score with weights 30/25/20/15/10; apply bands (<80 reject, 80–89 revision, 90–94 review, ≥95 high quality).
5. Any critical failure forces `reject` regardless of score.
6. Escalate uncertain items; never approve.

## Quality criteria

- Every finding cites a rule id and concrete evidence (source vs target excerpt).
- Verdict distinguishes `PASS`, `FAIL`, `BLOCKED`, `NOT TESTED`.
- LQA never writes to Crowdin and never marks approval.

## Failure handling

- Missing source context: semantic layer = `BLOCKED`, not PASS.
- Tooling unavailable: run the deterministic checks with a short script and record manual checks as `NOT TESTED`.

## Dependencies

Consumes outputs of the translation skills; feeds `zeroera-translation-review`.
