# Crowdin Production Pilot Report — Evidence Status

**Report status: NOT EXECUTED. No production write pilot has run for the autonomous pipeline.**

The autonomous workflow is merged and discovered by GitHub Actions. Its read path is verified against the live Crowdin API. Upload, edit, approval and final-read remain unexercised in production.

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
- `Crowdin Autonomous Translation Agent` read run `48411091519` (2026-12-09T21:36Z, success) — first execution of the repaired orchestrator against the real API.
- Read run `48415225710` on `963b1a5` (2026-12-10, success) — approval-resource semantics after the PR #48 fix.
- Read runs `48418278480` (string 1087) and `48418637378` (string 953) — untranslated pilot candidate verification.
- Thirteen read runs recorded in `docs/localization/retranslation/vi-retranslation-inventory.md` — approved-defect audit.

Observed records:

- String id `101` exists. Identifier: `ArmorStoreLevel5`. Source text: `需首先拥有一个至少5级的装配店`.
- Vietnamese translation id `105`: `Trước tiên, bạn cần phải sở hữu một Xưởng Lắp Ráp đạt ít nhất cấp 5` (created 2026-11-30).
- Approval id `1125` exists for translation `105`, string `101`, language `vi` (created 2026-12-07). Read run `48415225710` returned `approved: true` for that approval. The approval resource is the record of approval; the payload has no `approvalStatus` field.
- Therefore string `101` already has an approved human Vietnamese translation and is **disqualified** as a pilot target.
- String `1087` (`Clothes`, source `衣服`) has zero translations and zero approvals; read run `48418278480`.
- String `953` (`CabinLine.Text.5001010`, source `约好了就要准时！拉钩的事，我都记着呢~`) has zero translations and zero approvals; read run `48418637378`. This is the preferred pilot because it is a complete dialogue line with no placeholders.
- The earlier claim that string 101 was `Hello {name}` with translation id 900 was mock data. It was not production evidence.

## Approved-quality finding

The same read-only audit confirmed 13 defective translations that are currently approved. Two targets belong to entirely different source strings; four lose placeholders; five contain numeric/statistic errors; one is a 76-character source translated as only `：`; one mixes Chinese source text into the Vietnamese target.

This does not change the pilot target (string 953 is untranslated and unapproved), but it changes the acceptance rule: **a successful approval write is not a quality pass.** The pilot must run all three QA layers and native review before approval, and the result must be read back and checked. Details: `docs/localization/retranslation/vi-retranslation-inventory.md`.

## Workflow execution history

| Run | Workflow | Conclusion | Meaning |
|-----|----------|-----------|---------|
| 48325308997 | Crowdin localization sync | success | Language registry and export sync verified. |
| 48342011076 | Crowdin agent request | success | Read operation succeeded. |
| 48355875685 | Crowdin agent request | failure | Upload attempt rejected: `translation text must not be empty`. |
| 48355931920 | Crowdin agent request | failure | Edit attempt rejected: `translation id must be a positive integer`. |
| 48356030145 | Crowdin agent request | success | Verify operation read string 101 and translation 105. |
| 48409513196 | CI (PR #47) | success | Node checks, Rust checks, agent and autonomous suites executed in CI. |
| 48411091519 | Crowdin Autonomous Translation Agent | success | Real read: project, 11 languages, string 101, translation 105, approval 1125; exposed missing `approvalStatus`. |
| 48414441785 | CI (PR #48) | success | Node checks, Rust checks, approval-semantics tests. |
| 48415225710 | Crowdin Autonomous Translation Agent | success | Re-read approval 1125; `approved: true`; real-schema fix verified. |
| 48418278480 | Crowdin Autonomous Translation Agent | success | Read string 1087: no translations, no approvals. |
| 48418637378 | Crowdin Autonomous Translation Agent | success | Read string 953: no translations, no approvals. |
| 48419049377 … 48420335527 | Crowdin Autonomous Translation Agent | success | Thirteen read-only defect confirmations; see retranslation inventory. |
| — | Any autonomous write operation | **zero runs** | No upload, edit, approval or full pipeline has run in production. |

## What was proven

### Real API, read-only

- Authentication with `CROWDIN_PERSONAL_TOKEN` works inside the autonomous workflow.
- Project and language discovery work.
- String retrieval, translation listing and approval listing work.
- Approval semantics are correct after PR #48: approval-resource existence means approved; the payload has no `approvalStatus`.
- Approved quality is not guaranteed: 13 approved defects were confirmed.
- No production data was modified.

### Mock API

`tests/crowdin-autonomous-pipeline.test.mjs`: 18 tests covering read, upload guards, upload reuse, confirmation gate, production gate, placeholder rejection, edit id preservation, approval-resource protection, verify-after-edit, LQA blocking, approval creation, refusal to overwrite another approval, final-read failure/pass, the full pipeline and association fallback.

`tests/crowdin-agent-workflow.test.mjs`: 7/7.
`tests/crowdin-validation.test.mjs` + `tests/crowdin-translations.test.mjs` + `tests/crowdin-prune.test.mjs`: 12/12.
Combined: 37/37.

`tests/localization-intelligence.test.mjs`: 6/6, including generator `--check` and artifact invariants.

Mock tests do not prove Crowdin write permissions or production readiness.

## Required conditions for a real pilot

1. Owner sets or confirms repository variable `CROWDIN_PRODUCTION_WRITES_ENABLED=true` (this work did not enable it).
2. Owner selects a pilot string with **no approval resource** in the target language. String 101 is disqualified. String 953 is live-verified and preferred.
3. Owner provides real draft text in `text` (and optionally `final_text`).
4. Owner dispatches `operation=full-pipeline` with `confirm=I_UNDERSTAND`.
5. The run log, approval id and read-back are captured as production evidence.
6. The result is checked by semantic, linguistic and technical QA before the pilot is called successful.

## Current pilot status

| Acceptance item | Status |
|-----------------|--------|
| Autonomous workflow exists at `.github/workflows/crowdin-autonomous.yml` on `main` | PASS — merge `963b1a5` |
| Workflow discovered by GitHub Actions | PASS — id `447548762`, state `active` |
| Pipeline code executes all operations against a mock API | PASS — 18/18 |
| Pipeline read path executes against the real Crowdin API | PASS — runs `48411091519`, `48415225710` |
| Pipeline write path executes against the real Crowdin API | NOT TESTED |
| Production pilot evidence collected | FAIL — no write run exists |
| Pilot candidate has no translation and no approval | PASS — string 953, run `48418637378` |
| Approved translations protected | PASS (no write performed) / NOT TESTED (production write) |
| Approved translations are correct | FAIL — 13 live-confirmed defects |
| No production writes performed by this work | PASS — no write was executed |

## Exact next execution step

Owner authorizes production writes, provides draft Vietnamese text for string `953`, and dispatches `full-pipeline` with `confirm=I_UNDERSTAND`. Before approval, the draft must pass semantic, linguistic and technical QA and native review. Attach the run id, approval id and read-back to this report.

Without owner authorization, the safe next action is read-only verification and revision-candidate preparation. No write should be attempted.
