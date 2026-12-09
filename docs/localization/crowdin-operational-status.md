# Crowdin Operational Status — Verified Source of Truth

**Last updated:** 2026-12-10
**Repository:** `hericotta/Sisyphus-Deck`
**Default branch:** `main`
**Crowdin project:** `950551` (`sca-tid-zeroera`)

Status labels: **PASS**, **PASS (SCOPED)**, **FAIL**, **BLOCKED**, **NOT TESTED**, **UNVERIFIABLE**, **OWNER ACTION REQUIRED**.

## Delivery

| Item | Value |
|------|-------|
| PR #47 | [#47](https://github.com/hericotta/Sisyphus-Deck/pull/47) — merged 2026-12-09T21:33:02Z |
| PR #47 merge commit | `8d29c3e74c20e06b72692808f5eec955254fd158` |
| PR #48 | [#48](https://github.com/hericotta/Sisyphus-Deck/pull/48) — real approval-resource semantics |
| PR #48 merge commit | `963b1a5da3fe39c378b41f708f58080118548c0a` |
| PR #49 | [#49](https://github.com/hericotta/Sisyphus-Deck/pull/49) — merged 2026-12-09T22:47:37Z |
| PR #49 merge commit / current `main` | `7d6ddfc2d180343381e0521319dde5fe47b8e92e` |
| Workflow id | `447548762` — `Crowdin Autonomous Translation Agent`, state `active` |
| Workflow path | `.github/workflows/crowdin-autonomous.yml` on `main` |
| Workflow URL | https://github.com/hericotta/Sisyphus-Deck/actions/workflows/crowdin-autonomous.yml |
| CI run (PR #47) | `48409513196` — Node/Rust checks pass; Local staging QA `48409513081`; validate-pr `48409513103` |
| CI run (PR #48) | `48414441785` — Node/Rust checks pass; Local staging QA `48414441781`; validate-pr `48414441596` |
| CI run (PR #49) | `48423051882` — Node/Rust checks pass; Local staging QA `48423051809`; validate-pr `48423051871` |
| Real read run (first repair) | `48411091519` — success |
| Real read run (post approval-semantics fix) | `48415225710` — success; approval `1125` returns `approved: true` |

## Capability status

| Capability | Status | Evidence |
|------------|--------|----------|
| Crowdin project identity and language list | PASS | `data/localization/languages.json`, API-verified at `2026-12-09T14:34:04.975Z`. 11 targets: de, en, fr, id, it, ja, ko, pt-PT, ru, th, vi. |
| Source inventory | PASS | `data/source/StringCn_zh-Hans.textmap.json`, 10,396 keys. |
| Crowdin sync workflow | PASS | `.github/workflows/crowdin-sync.yml`; run `48400447388` success. |
| Single-step agent (read/verify) | PASS | `.github/workflows/crowdin-agent.yml`; runs `48342011076`, `48356030145` success. |
| Single-step agent (upload/edit) | FAIL | Runs `48355875685`, `48355931920` failed validation before writing. No successful real write exists. |
| Autonomous workflow discovered by Actions | PASS | Workflow id `447548762`, state `active`, path on `main`. |
| Autonomous read against real API | PASS | Runs `48411091519` and `48415225710` success. The latter confirms approval-resource semantics after the fix. |
| Autonomous upload/edit against real API | NOT TESTED | Code paths covered by mock only. |
| Autonomous approval against real API | NOT TESTED | `POST /approvals` implemented; approval resource semantics verified read-only. |
| Autonomous final read against real API | NOT TESTED | Requires a write run. |
| `CROWDIN_PRODUCTION_WRITES_ENABLED` | UNVERIFIABLE / OWNER ACTION REQUIRED | Repository variable value cannot be inspected with available tools. Not changed by this work. |
| Existing human-approved translations preserved | PASS | No write was executed. All 13 audited defects remain untouched in Crowdin. |
| CI runs agent and autonomous tests | PASS | 18 autonomous + 7 agent + 12 validation/translations/prune tests. New intelligence suite: 6/6. |
| Localization intelligence layer | PASS (SCOPED) | PR #49 merged as `7d6ddfc`; XLIFF/API/repository reconciliation in `data/localization/intelligence/` and `docs/localization/intelligence/`. Snapshot-based, not a live full export. |
| Approved-translation quality audit | FAIL | 13 live-confirmed defective translations are approved. See `docs/localization/retranslation/vi-retranslation-inventory.md`. |
| Production pilot | FAIL / OWNER ACTION REQUIRED | No write run exists. String `953` is live-verified untranslated with no approval and is the preferred pilot. |

## Local test evidence

Executed in the repair/intelligence worktree on 2026-12-10:

| Command | Result |
|---------|--------|
| `node --check scripts/crowdin/autonomous-pipeline.mjs` | exit 0 |
| `node --test tests/crowdin-autonomous-pipeline.test.mjs` | 18 tests, 18 pass, 0 fail |
| `node --test tests/crowdin-agent-workflow.test.mjs` | 7 tests, 7 pass, 0 fail |
| `node --test tests/crowdin-validation.test.mjs tests/crowdin-translations.test.mjs tests/crowdin-prune.test.mjs` | 12 tests, 12 pass, 0 fail |
| Combined Crowdin command | 37 tests, 37 pass, 0 fail |
| Combined six-file command (five Crowdin suites + intelligence) | 43 tests, 43 pass, 0 fail |
| `node --check scripts/localization/build-intelligence.mjs` | exit 0 |
| `node scripts/localization/build-intelligence.mjs --check` | `INTELLIGENCE_CHECK_PASS`; 1,370 segments, 4 placeholder mismatches, 200 candidates |
| `node --test tests/localization-intelligence.test.mjs` | 6 tests, 6 pass, 0 fail |
| `npx --yes js-yaml .github/workflows/crowdin-autonomous.yml` | valid YAML |

## Real API evidence

### Approval semantics

Run `48415225710` on `963b1a5` re-read approval `1125`:

| Fact | Observed value |
|------|----------------|
| Approval id | `1125` |
| Translation id | `105` |
| String / language | `101` / `vi` |
| Approval state | `approved: true`; approval-resource existence, no `approvalStatus` field |
| Translation payload | Omits `stringId`, `languageId`, `approvalStatus` |

The pipeline resolves translation association from payload fields when present, then the workflow's `string_id`/`language_id` inputs, then the approval record. It does not infer approval from XLIFF `approved` attributes.

### Approved-quality audit

Read-only runs after the repair re-read 15 strings. The 13 strings listed in the retranslation inventory were confirmed as approved defects; the other two confirmed untranslated pilot candidates.

| Finding | Live evidence |
|---------|---------------|
| 13 approved translations have confirmed defects | `docs/localization/retranslation/vi-retranslation-inventory.md`; runs `48419049377`, `48419143283`, `48419212703`, `48419299971`, `48419393127`, `48419779423`, `48419849516`, `48419945686`, `48420037121`, `48420124833`, `48420190625`, `48420250208`, `48420335527` |
| String `1087` (`Clothes`, `衣服`) is untranslated and unapproved | Run `48418278480`; `translations: []`, `approvals: []` |
| String `953` (`CabinLine.Text.5001010`, `约好了就要准时！拉钩的事，我都记着呢~`) is untranslated and unapproved | Run `48418637378`; `translations: []`, `approvals: []` |

The 13 defects include two targets that belong to different source strings, four placeholder losses, five numeric/statistic errors, one catastrophic truncation and one mixed Chinese/Vietnamese target. Approval was active for every one. **Approval progress is not quality evidence.**

## What is deliberately NOT claimed

- The autonomous pipeline is not production-write-verified.
- No production translation was uploaded, edited, deleted, disapproved or approved by this work.
- Mock tests are not real API tests. The read path is real-API verified; write paths are not.
- The intelligence layer is snapshot-based and not a live full export; its terminology observations are not an approved glossary.
- No numeric LQA score is assigned to the 13 defects. Semantic and naturalness dimensions need independent native review; critical failures override scores.
- The earlier pilot identifiers (`Hello {name}`, translation id 900) were mock data and remain retracted.

## Owner actions required

1. Review the 13 live-confirmed approved defects and authorize a correction cycle. Corrections must be revision candidates, pass all three QA layers, and receive native review before approval.
2. For the untranslated pilot, confirm `CROWDIN_PRODUCTION_WRITES_ENABLED=true` only when ready. String `953` is live-verified and preferred; provide real draft text and dispatch `full-pipeline` with `confirm=I_UNDERSTAND`.
3. Record the write run URL, approval id and read-back in `crowdin-production-pilot-report.md`.
4. Decide whether `CV.*` display names and `MaterialDes.265006` should remain mixed-script or be localized.
5. If approval semantics differ on another project, re-verify the approval payload before enabling writes.

## Exact next execution step

Owner authorization is required for either path:

- **Correction path:** approve a revision cycle for one or more of the 13 strings; agent prepares candidates and runs QA, but does not overwrite approved text.
- **Untranslated pilot path:** authorize string `953` with real draft text and production writes enabled; then dispatch `full-pipeline` with `confirm=I_UNDERSTAND`.

Without owner authorization, the safe next action is read-only verification and candidate preparation.
