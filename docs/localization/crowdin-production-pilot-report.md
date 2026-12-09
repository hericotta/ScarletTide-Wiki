# Crowdin Production Pilot Report — Evidence Status

**Report status: NOT EXECUTED. No production write pilot has run for the autonomous pipeline.**

The autonomous workflow is now merged and discovered by GitHub Actions, and its read path has been verified against the live Crowdin API. Upload, edit, approval and final-read remain unexercised in production.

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

Evidence sources:

- `Crowdin agent request` run `48356030145` (2026-12-09T16:59:44Z, success).
- `Crowdin Autonomous Translation Agent` read run `48411091519` (2026-12-09T21:36Z, success) — the first execution of the repaired orchestrator against the real API.

Observed records:

- String id `101` exists. Identifier: `ArmorStoreLevel5`. Source text: `需首先拥有一个至少5级的装配店`.
- Vietnamese translation id `105`: `Trước tiên, bạn cần phải sở hữu một Xưởng Lắp Ráp đạt ít nhất cấp 5` (created 2026-11-30).
- Approval id `1125` exists for translation `105`, string `101`, language `vi` (created 2026-12-07). The approval resource is the record of approval; the payload has no `approvalStatus` field.
- Therefore string `101` already has an approved human Vietnamese translation and is **disqualified** as a pilot target.
- The earlier claim that string 101 was `Hello {name}` with translation id 900 was mock data. It was not production evidence.

## Workflow execution history

| Run | Workflow | Conclusion | Meaning |
|-----|----------|-----------|---------|
| 48325308997 | Crowdin localization sync | success | Language registry and export sync verified. |
| 48342011076 | Crowdin agent request | success | Read operation succeeded. |
| 48355875685 | Crowdin agent request | failure | Upload attempt rejected: `translation text must not be empty`. |
| 48355931920 | Crowdin agent request | failure | Edit attempt rejected: `translation id must be a positive integer`. |
| 48356030145 | Crowdin agent request | success | Verify operation read string 101 and translation 105. |
| 48409513196 | CI (PR #47) | success | Node checks, Rust checks, agent and autonomous suites executed in CI. |
| 48411091519 | Crowdin Autonomous Translation Agent | success | Real read: project, 11 languages, string 101, translation 105, approval 1125. |
| — | Any autonomous write operation | **zero runs** | No upload, edit, approval or full pipeline has run in production. |

## What was proven

### Real API, read-only

- Authentication with `CROWDIN_PERSONAL_TOKEN` works inside the autonomous workflow.
- Project and language discovery work.
- String retrieval, translation listing and approval listing work.
- Approval semantics were verified: approval `1125` exists without an `approvalStatus` field; the pipeline now treats approval-resource existence as approved.
- No production data was modified.

### Mock API

`tests/crowdin-autonomous-pipeline.test.mjs`: 18 tests covering read, upload guards, upload reuse, confirmation gate, production gate, placeholder rejection, edit id preservation, approval-resource protection, verify-after-edit, LQA blocking, approval creation, refusal to overwrite another approval, final-read failure/pass, the eight-stage full pipeline and association fallback.

`tests/crowdin-agent-workflow.test.mjs`: 7/7.
`tests/crowdin-validation.test.mjs` + `tests/crowdin-translations.test.mjs` + `tests/crowdin-prune.test.mjs`: 12/12.
Combined: 37/37.

Mock tests do not prove Crowdin write permissions or production readiness.

## Required conditions for a real pilot

1. Owner sets or confirms repository variable `CROWDIN_PRODUCTION_WRITES_ENABLED=true` (this work did not enable it).
2. Owner selects a pilot string with **no approval resource** in the target language. String 101 is disqualified.
3. Owner provides real draft text in `text` (and optionally `final_text`).
4. Owner dispatches `operation=full-pipeline` with `confirm=I_UNDERSTAND`.
5. The run log, approval id and read-back are captured as production evidence.

## Current pilot status

| Acceptance item | Status |
|-----------------|--------|
| Autonomous workflow exists at `.github/workflows/crowdin-autonomous.yml` on `main` | PASS — merge `8d29c3e` |
| Workflow discovered by GitHub Actions | PASS — id `447548762`, state `active` |
| Pipeline code executes all eight operations against a mock API | PASS — 18/18 |
| Pipeline read path executes against the real Crowdin API | PASS — run `48411091519` |
| Pipeline write path executes against the real Crowdin API | NOT TESTED |
| Production pilot evidence collected | FAIL — no write run exists |
| Approved translations protected | PASS (mock-tested, real approval shape) / NOT TESTED (production write) |
| No production writes performed by this work | PASS — no write was executed |

## Exact next execution step

After the approval-semantics fix is merged and the owner has authorized production writes: dispatch `read` for a candidate Vietnamese string, confirm it has no approval resource, then dispatch `full-pipeline` with that string, real text, and `confirm=I_UNDERSTAND`. Attach the run id and approval id to this report.
