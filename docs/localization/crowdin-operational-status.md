# Crowdin Operational Status — Verified Source of Truth

**Last updated:** 2026-12-10
**Repository:** `hericotta/Sisyphus-Deck`
**Default branch:** `main`
**Crowdin project:** `950551` (`sca-tid-zeroera`)

Status labels: **PASS**, **PASS (SCOPED)**, **FAIL**, **BLOCKED**, **NOT TESTED**, **UNVERIFIABLE**, **OWNER ACTION REQUIRED**.

| Capability | Status | Evidence |
|------------|--------|----------|
| Crowdin project identity and language list | PASS | `data/localization/languages.json`, generated from the API by sync run `48325308997` (2026-12-09T14:33Z). 11 targets: de, en, fr, id, it, ja, ko, pt-PT, ru, th, vi. |
| Source inventory | PASS | `data/source/StringCn_zh-Hans.textmap.json`, 10,396 keys. |
| Crowdin sync workflow | PASS | `.github/workflows/crowdin-sync.yml`; run `48400447388` success on 2026-12-09T20:40Z. |
| Single-step agent (read/verify) | PASS | `.github/workflows/crowdin-agent.yml`; runs `48342011076`, `48356030145` success. Real string 101 / translation 105 observed. |
| Single-step agent (upload/edit) | FAIL | Runs `48355875685`, `48355931920` failed validation before any write. No successful real write exists. |
| Autonomous pipeline code | PASS (SCOPED) | `scripts/crowdin/autonomous-pipeline.mjs`; 17/17 mock tests pass locally. Real API: NOT TESTED. |
| Autonomous workflow file | PASS (SCOPED) | `.github/workflows/crowdin-autonomous.yml`; YAML parse passed; branch-only until PR merge. |
| Autonomous workflow on GitHub `main` | BLOCKED | PR required. Merge SHA will be recorded here after merge. |
| Real Crowdin upload through autonomous pipeline | NOT TESTED | No run exists; production gate state unknown. |
| Real Crowdin edit with id preservation | NOT TESTED | Covered by mock only. |
| Real Crowdin approval | NOT TESTED | `POST /projects/{id}/approvals` implemented and mock-tested; never called live. |
| `CROWDIN_PRODUCTION_WRITES_ENABLED` | UNVERIFIABLE / OWNER ACTION REQUIRED | Repository variable value cannot be inspected with available tools. |
| Existing human-approved translations preserved | PASS | No write was executed. Upload/edit/approve guards are mock-tested. |
| CI runs agent and autonomous tests | PASS (SCOPED) | `.github/workflows/ci.yml` now lists `tests/crowdin-agent-workflow.test.mjs` and `tests/crowdin-autonomous-pipeline.test.mjs`. Verified on the PR run once available. |

## Local test evidence

Executed in the repair worktree on 2026-12-10:

| Command | Result |
|---------|--------|
| `node --check scripts/crowdin/autonomous-pipeline.mjs` | exit 0 |
| `node --test tests/crowdin-autonomous-pipeline.test.mjs` | 17 tests, 17 pass, 0 fail (24.8s) |
| `node --test tests/crowdin-agent-workflow.test.mjs tests/crowdin-validation.test.mjs tests/crowdin-translations.test.mjs tests/crowdin-prune.test.mjs` | 19 tests, 19 pass, 0 fail (10.5s) |
| `npx --yes js-yaml .github/workflows/crowdin-autonomous.yml` | valid YAML |

Counts by suite when run separately:

- `tests/crowdin-agent-workflow.test.mjs`: 7/7
- `tests/crowdin-validation.test.mjs` + `tests/crowdin-translations.test.mjs` + `tests/crowdin-prune.test.mjs`: 12/12
- `tests/crowdin-autonomous-pipeline.test.mjs`: 17/17

Both `7 + 12 = 19` and the combined command above are consistent; the combined run reports 19 tests because the new suite is separate.

## GitHub delivery evidence

| Item | Value |
|------|-------|
| Repair branch | `fix/crowdin-autonomous-pipeline-repair` |
| Base | `origin/main` = `3830e92205ead06550770f3c5bb13082a893aceb` |
| Pull request | Pending creation — update this row with URL and number. |
| Merge commit | Pending — update after merge. |
| Workflow URL | `https://github.com/hericotta/Sisyphus-Deck/actions/workflows/crowdin-autonomous.yml` (active after merge). |

## What is deliberately NOT claimed

- The autonomous pipeline is not production-verified.
- No production translation was uploaded, edited or approved by this work.
- The earlier pilot report's identifiers (`Hello {name}`, translation id 900) were mock data; they are retracted in `crowdin-agent-discrepancy-report.md`.
- Mock tests are not real API tests.

## Owner actions required

1. Review and merge the repair pull request.
2. After merge, verify the workflow appears under Actions with a Run workflow button and `main` selector.
3. If a real pilot is desired: set `CROWDIN_PRODUCTION_WRITES_ENABLED=true`, choose an untranslated string (not 101), provide real text, and dispatch `full-pipeline` with `confirm=I_UNDERSTAND`.
4. Record the run URL and read-back evidence in `crowdin-production-pilot-report.md`.

## Exact next execution step

Merge the repair PR, then dispatch a read-only `operation=read` for project `950551`, `language_id=vi`, with a real `string_id`, and confirm the workflow discovery and read path.
