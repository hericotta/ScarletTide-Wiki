# Localization Quality Standard

Machine-readable rules: `data/localization/intelligence/quality-rules/zeroera-quality-rules.json`.

## Three independent layers

**A. Semantic** (30 pts): meaning preserved, no invented mechanics, all conditions, correct direction, targets, durations, numbers, limitations, no drift. Critical ids: SEM-001…005.

**B. Linguistic** (20 pts naturalness + 15 terminology): native grammar, natural phrasing, register, glossary consistency, game tone, readability. Critical-adjacent: terminology conflict blocks review.

**C. Technical** (25 mechanical + 10 integrity): key preservation, placeholder integrity, variables, markup, escaping, plural categories, JSON validity, Unicode, truncation, duplicate keys.

Passing one layer never implies another.

## Scoring

| Category | Weight |
| --- | ---: |
| Semantic accuracy | 30 |
| Mechanical accuracy | 25 |
| Linguistic naturalness | 20 |
| Terminology consistency | 15 |
| Technical integrity | 10 |

Bands: **<80 reject · 80–89 revision · 90–94 review-eligible · 95–100 high quality**. Initial thresholds, not proof of correctness.

## Critical failures (always override score)

Wrong skill effect · reversed condition · wrong percentage · missing placeholder · wrong character identity · wrong target or duration · broken markup · empty target · source echo.

## Status vocabulary

`PASS` · `PASS (SCOPED)` · `FAIL` · `BLOCKED` · `NOT TESTED` · `UNVERIFIABLE` · `OWNER ACTION REQUIRED`.

## Approval policy

- Numeric score never approves. Human review is required for all pending candidates; owner authorization is required for any Crowdin approval write.
- Uncertain or high-impact strings escalate (`native-review-required` when the reviewer cannot judge the locale natively).
- Existing approved translations are protected until a replacement passes review.

## Verification evidence

- Technical checks are deterministic and scriptable (placeholder/digit/Han/markup/JSON).
- Semantic and linguistic checks require a reviewer with the source context brief; their verdicts cite rule ids and excerpts.
- Every report distinguishes what was executed from what was not.
