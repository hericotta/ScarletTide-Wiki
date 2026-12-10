# Retranslation Quality Report

Scope: the 66 seeded candidates (6 strings × 11 locales). Technical/mechanical layers are computed deterministically; semantic, linguistic and terminology layers are **agent self-assessment** pending human/native review. A numeric score never approves.

## Aggregate bands

| Band | Count |
| --- | ---: |
| high-quality (≥95) | 40 |
| review-eligible (90–94) | 0 |
| revision (80–89) | 26 |
| reject (<80) | 0 |
| Technical critical failures | **0** |

## Per locale

| Locale | Bands | Notes |
| --- | --- | --- |
| en | 6 high-quality | |
| vi | 6 high-quality | replaces 6 confirmed-defective strings |
| fr | 6 high-quality | |
| it | 6 high-quality | |
| pt-PT | 6 high-quality | |
| de | 5 high-quality, 1 revision | long story line at medium confidence |
| id | 5 high-quality, 1 revision | long story line at medium confidence |
| ja | 6 revision | medium confidence (kanji/punctuation conventions) |
| ko | 6 revision | medium confidence |
| ru | 6 revision | medium confidence (plural/case) |
| th | 6 revision | medium confidence (spacing/register) |

The 26 revision-band items are capped by medium/low self-confidence, not by technical failures: 88 points = 26 semantic + 25 mechanical + 15 linguistic + 12 terminology + 10 technical. They are eligible for review only after native review raises confidence.

## What was verified vs not

- **Verified (computed):** placeholder sets, digit sequences, markup tags, empty/source-echo targets, Han-character rule (ja exempt), JSON/UTF-8 validity, key/id preservation.
- **Not verified:** native grammar/naturalness for ja/ko/ru/th (and register for de/id), semantic equivalence by an independent reviewer, plural-sensitive rendering (seed contains no plural-bearing strings).
- **Escalated:** every ja/ko/ru/th candidate → `native-review-required`.

## Known quality evidence outside the seed

13 approved VI strings are live-confirmed defective (critical/major) in `vi-retranslation-inventory.md`; they are the reason VI style rules forbid reuse. EN has 175 source-echo strings requiring triage.

## Verdict

Quality infrastructure: **PASS (SCOPED)**. Translation quality of production locales: **NOT TESTED** beyond the seed; full QA remains **OWNER ACTION REQUIRED** for native review and approval.
