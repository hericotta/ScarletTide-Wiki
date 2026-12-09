# Crowdin Operational Status — Verified Source of Truth

**Last updated:** 2026-12-10
**Repository:** `hericotta/Sisyphus-Deck`
**Default branch:** `main`
**Crowdin project:** `950551` (`sca-tid-zeroera`)

Status labels: **PASS**, **PASS (SCOPED)**, **FAIL**, **BLOCKED**, **NOT TESTED**, **UNVERIFIABLE**, **OWNER ACTION REQUIRED**.

## Delivery

| Item | Value |
|------|-------|
| Pull request | [#47](https://github.com/hericotta/Sisyphus-Deck/pull/47) — merged 2026-12-09T21:33:02Z |
| Merge commit | `8d29c3e74c20e06b72692808f5eec955254fd158` |
| Workflow id | `447548762` — `Crowdin Autonomous Translation Agent`, state `active` |
| Workflow path | `.github/workflows/crowdin-autonomous.yml` on `main` |
| Workflow URL | https://github.com/hericotta/Sisyphus-Deck/actions/workflows/crowdin-autonomous.yml |
| CI run (PR) | `48409513196` — Node checks, Rust checks pass; Local staging QA pass |
| Real read run | `48411091519` — success, `workflow_dispatch` on `main` |

## Capability status

| Capability | Status | Evidence |
|------------|--------|----------|
| Crowdin project identity and language list | PASS | `data/localization/languages.json`, generated from the API by sync run `48325308997`. 11 targets: de, en, fr, id, it, ja, ko, pt-PT, ru, th, vi. |
| Source inventory | PASS | `data/source/StringCn_zh-Hans.textmap.json`, 10,396 keys. |
| Crowdin sync workflow | PASS | `.github/workflows/crowdin-sync.yml`; run `48400447388` success. |
| Single-step agent (read/verify) | PASS | `.github/workflows/crowdin-agent.yml`; runs `48342011076`, `48356030145` success. |
| Single-step agent (upload/edit) | FAIL | Runs `48355875685`, `48355931920` failed validation before writing. No successful real write exists. |
| Autonomous workflow discovered by Actions | PASS | Workflow id `447548762`, state `active`, path on `main`. |
| Autonomous read against real API | PASS | Run `48411091519` success; returned 11 languages, string 101, translation 105 and approval 1125. |
| Autonomous upload/edit against real API | NOT TESTED | Code paths covered by mock only. |
| Autonomous approval against real API | NOT TESTED | `POST /approvals` implemented; approval resource semantics verified read-only via approval 1125. |
| Autonomous final read against real API | NOT TESTED | Requires a write run. |
| `CROWDIN_PRODUCTION_WRITES_ENABLED` | UNVERIFIABLE / OWNER ACTION REQUIRED | Repository variable value cannot be inspected with available tools. |
| Existing human-approved translations preserved | PASS | No write was executed. Upload/edit/approve guards are mock-tested against the real approval-resource shape. |
| CI runs agent and autonomous tests | PASS | PR #47 Node checks `48409513196` passed with `tests/crowdin-agent-workflow.test.mjs` and `tests/crowdin-autonomous-pipeline.test.mjs` in CI. |

## Local test evidence

Executed in the repair worktree on 2026-12-10:

| Command | Result |
|---------|--------|
| `node --check scripts/crowdin/autonomous-pipeline.mjs` | exit 0 |
| `node --test tests/crowdin-autonomous-pipeline.test.mjs` | 18 tests, 18 pass, 0 fail (26.3s) |
| `node --test tests/crowdin-agent-workflow.test.mjs` | 7 tests, 7 pass, 0 fail |
| `node --test tests/crowdin-validation.test.mjs tests/crowdin-translations.test.mjs tests/crowdin-prune.test.mjs` | 12 tests, 12 pass, 0 fail |
| Combined command over all five files | 37 tests, 37 pass, 0 fail (27.2s) |
| `npx --yes js-yaml .github/workflows/crowdin-autonomous.yml` | valid YAML |

## Real API evidence

Run `48411091519` (`Crowdin Autonomous Translation Agent`, read operation):

| Fact | Observed value |
|------|----------------|
| Project | `950551`, identifier `sca-tid-zeroera`, name `Thủy Triều Đỏ: ZeroERA` |
| Source language | `zh-CN` |
| Target languages | fr, de, it, ja, ko, pt-PT, ru, en, vi, id, th (11) |
| String 101 | identifier `ArmorStoreLevel5`, source `需首先拥有一个至少5级的装配店` |
| Translation 105 (vi) | `Trước tiên, bạn cần phải sở hữu một Xưởng Lắp Ráp đạt ít nhất cấp 5` |
| Approval 1125 | `translationId=105`, `stringId=101`, `languageId=vi`, created 2026-12-07; no `approvalStatus` field |
| Vietnamese progress | 14% translated and approved; 1,370 of 13,229 phrases |

The approval record's existence is what marks translation 105 as approved. The pipeline was corrected to use that semantic instead of a nonexistent `approvalStatus` field.

## What is deliberately NOT claimed

- The autonomous pipeline is not production-write-verified.
- No production translation was uploaded, edited or approved by this work.
- The earlier pilot report's identifiers (`Hello {name}`, translation id 900) were mock data; they are retracted in `crowdin-agent-discrepancy-report.md`.
- Mock tests are not real API tests. The read path is real-API verified; write paths are not.

## Owner actions required

1. If a real write pilot is desired: confirm `CROWDIN_PRODUCTION_WRITES_ENABLED=true`, choose an untranslated string (not 101), provide real text, and dispatch `full-pipeline` with `confirm=I_UNDERSTAND`.
2. Record the run URL and read-back evidence in `crowdin-production-pilot-report.md`.
3. If approval semantics differ on another project, re-verify the approval payload before enabling writes.

## Exact next execution step

Dispatch a read-only `operation=read` again after the approval-semantics fix is merged, then (only with owner authorization) run a single `full-pipeline` pilot on an untranslated Vietnamese string.
