# Crowdin Production Pilot Report — Evidence Status

**Report status: NOT EXECUTED. No production pilot has ever run for the autonomous pipeline.**

This file replaces an earlier report that presented mock-server values as production evidence. The corrections are documented in `crowdin-agent-discrepancy-report.md`.

## Verified project facts

Source of truth: `data/localization/languages.json` and `data/crowdin/sync-status.json`, generated from the Crowdin API by the successful `Crowdin localization sync` run `48325308997` on 2026-12-09T14:33Z.

| Fact | Value |
|------|-------|
| Project id | 950551 |
| Project slug | sca-tid-zeroera |
| Project name | Thủy Triều Đỏ: ZeroERA |
| Source language | zh-CN |
| Target languages | de, en, fr, id, it, ja, ko, pt-PT, ru, th, vi |
| Words total | 217,388 |
| Phrases total | 13,229 |
| English coverage | 59% translated and approved (12,916 phrases) |
| Vietnamese coverage | 14% translated and approved (1,370 phrases) |
| Other languages | 0% |
| Repository source entries | 10,396 keys in `data/source/StringCn_zh-Hans.textmap.json` |

## Verified production records

Evidence source: logs of `Crowdin agent request` run `48356030145` (2026-12-09T16:59:44Z, conclusion success, `workflow_dispatch`, branch `main`).

- String id `101` exists. Identifier: `ArmorStoreLevel5`. Source text: `需首先拥有一个至少5级的装配店`.
- It already has a Vietnamese translation id `105`: `Trước tiên, bạn cần phải sở hữu một Xưởng Lắp Ráp đạt ít nhất cấp 5` (created 2026-11-30).
- The earlier claim that string 101 was `Hello {name}` with translation id 900 was mock data. It was not production evidence.

## Workflow execution history

| Run | Workflow | Conclusion | Meaning |
|-----|----------|-----------|---------|
| 48325308997 | Crowdin localization sync | success | Language registry and export sync verified. |
| 48342011076 | Crowdin agent request | success | Read operation succeeded. |
| 48355875685 | Crowdin agent request | failure | Upload attempt rejected: `translation text must not be empty`. |
| 48355931920 | Crowdin agent request | failure | Edit attempt rejected: `translation id must be a positive integer`. |
| 48356030145 | Crowdin agent request | success | Verify operation read string 101 and translation 105. |
| — | Any workflow named Autonomous | **zero runs exist** | The autonomous workflow never ran, because it was never on `main`. |

## What was proven by mock tests

Local mock-API tests exist and pass:

- `tests/crowdin-autonomous-pipeline.test.mjs`: 17/17 covering read, upload guards, upload reuse, confirmation gate, production gate, placeholder rejection, edit id preservation, approved-translation protection, verify-after-edit, LQA blocking, approval via the approvals endpoint, refusal to overwrite another approval, final-read failure/pass, and the eight-stage full pipeline.
- `tests/crowdin-agent-workflow.test.mjs`: 7/7.
- `tests/crowdin-validation.test.mjs` + `tests/crowdin-translations.test.mjs` + `tests/crowdin-prune.test.mjs`: 12/12.

Mock tests do not prove Crowdin permissions, production configuration, or production readiness.

## Required conditions for a real pilot

1. This repair is merged to `main`; the workflow only runs from `main`.
2. The owner sets repository variable `CROWDIN_PRODUCTION_WRITES_ENABLED=true` (this work did not enable it).
3. The owner selects a pilot string that has **no approved translation** in the target language. String 101 is disqualified.
4. The owner provides real draft text in `text` (and optionally `final_text`).
5. The owner dispatches `operation=full-pipeline` with `confirm=I_UNDERSTAND`.
6. The run log and step summary are captured as production evidence.

## Current pilot status

| Acceptance item | Status |
|-----------------|--------|
| Autonomous workflow exists at `.github/workflows/crowdin-autonomous.yml` on the repair branch | PASS (SCOPED — branch only) |
| Workflow merged to `main` | BLOCKED — pull request required |
| Pipeline code executes all eight operations against a mock API | PASS |
| Pipeline executes against the real Crowdin API | NOT TESTED |
| Production pilot evidence collected | FAIL — no run exists |
| Approved translations protected | PASS (mock-tested) / NOT TESTED (production) |
| No production writes performed by this work | PASS — no write was executed |

## Exact next execution step

After the repair PR is merged and the owner has authorized production writes: dispatch `read` for a candidate string in `vi`, confirm the string has no approved translation, then dispatch `full-pipeline` with that string, real text, and `confirm=I_UNDERSTAND`, and attach the run id to this report.
