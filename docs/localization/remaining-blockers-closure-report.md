# Remaining blockers closure report

Date: 2026-12-09
Repository: `hericotta/Sisyphus-Deck`
Production branch: `main`
Crowdin project: `950551` (`sca-tid-zeroera`)
Production SHA at investigation start: `9cab7ef`
Production SHA at report time: `ab9689f`
Public URL: `https://sisyphus.share.zrok.io`

Classification key: **PASS** = measured with evidence, **FAIL** = reproducible error,
**BLOCKED** = cannot continue without an external/platform action, **NOT TESTED** = not executed,
**MOCK TESTED** = fixture only.

## A. Scheduled workflow

| Item | Value |
| --- | --- |
| Workflow file | `.github/workflows/crowdin-sync.yml` |
| Cron | `*/30 * * * *` (UTC) |
| Workflow state | `active` (GitHub API id `444725140`) |
| Default branch | `main` |
| Repository | public, not archived, not disabled |

Last real `schedule` runs:

| Run | Event | Created | Conclusion | Head SHA |
| --- | --- | --- | --- | --- |
| `48228898706` | `schedule` | 2026-12-09T04:29:47Z | success | `437a185` |
| `48144620205` | `schedule` | 2026-12-08T19:39:23Z | success | `7888157` |
| `48010070347` | `schedule` | 2026-12-08T07:22:29Z | success | `0776fef` |

From 04:29Z until at least 13:14Z there were **17 consecutive missed cron slots** with no
`schedule` run at all. All other events (push, pull_request, workflow_dispatch) raced normally
through the same hours, which rules out a repository-wide Actions outage.

Manual runs remain successful and are **not** counted as schedule evidence:
`48235244493`, `48263444149`, `48274500784` (`workflow_dispatch`).

Configuration review:

- YAML is valid; trigger structure is correct.
- The job `if` only skips `pull_request`; the gate step maps `sync` mode to
  `enabled=false` only when `CROWDIN_SYNC_ENABLED != true`. The variable is `true`.
- `concurrency.group: crowdin-sync` with `cancel-in-progress: false` queues instead of cancelling.
- The workflow file on `main` did not change in a way that would lose schedule recognition.

Classification: **BLOCKED**. Evidence points to GitHub's scheduler not firing this workflow
(delayed/missed schedule events are a known GitHub Actions behaviour, especially for frequent
crons). No code change can force GitHub to emit the event. A heartbeat workflow that re-dispatches
itself was deliberately **not** added: it would burn runner minutes and create an endless loop.
The manual path is proven; only the unattended trigger is missing.

Unblock condition: GitHub fires a `schedule` run, or the repository owner approves an external
scheduler (for example a GitHub-Cron service) that dispatches `workflow_dispatch` every 30 minutes.

## B. Crowdin language lifecycle

Snapshot before (2026-12-09 13:00Z, Crowdin API via MCP):

| Field | Value |
| --- | --- |
| Project | `950551`, `sca-tid-zeroera` |
| Source | `zh-CN` |
| Targets | `fr, de, it, ja, ko, pt-PT, ru, en, vi, id, th` |
| With approved translations | `en` 59%, `vi` 14% (all translations approved) |
| At 0% | `fr, de, it, ja, ko, pt-PT, ru, id, th` |

Registry in `data/localization/languages.json` matches: 11 configured, 2 ready, 2 selectable,
3 website locales. `/api/locale/ja` and `/api/locale/de` return 400 locally and on public;
`/api/locale/en`, `/vi`, `/zh` return 303.

Mutation performed: **none**. No language was added, removed, disabled, or edited on the real
project, because:

- the restored mutation would need an explicit test language and exact rollback proof;
- project production writes must stay off unless the owner approves a test project;
- PR #27 (prepared protected agent workflow) exists for this purpose but is draft and unmerged.

| Lifecycle case | Status |
| --- | --- |
| Read real project state (API ↔ registry ↔ locale API) | **PASS** |
| Live addition observed | **PASS** historically (2 → 11 languages discovered automatically) |
| Live disable/remove | **NOT TESTED** |
| Duplicate locale spelling on real project | **NOT TESTED** |
| EN/VI unaffected while testing | **PASS** (no mutation was made) |

## C. Locale normalization

Cases covered by unit tests (`tests/language-registry.test.mjs`, incl. PR #31):

| Case | Expected | Status |
| --- | --- | --- |
| `pt-PT` vs `pt-pt` | same canonical `pt-PT`, one entry | MOCK TESTED |
| case variants `ZH-cn`, `vi_vn` | canonical `zh-CN`, `vi-VN` | MOCK TESTED |
| duplicate Crowdin ids (`pt-PT`, `pt-pt`, `en`, `en-GB`) | winners keep `mergedFrom`; no id invented or dropped | MOCK TESTED |
| en-GB/en-US | same website locale `en` | MOCK TESTED |
| zh-Hans vs zh-TW | distinct (Simplified vs Traditional) | MOCK TESTED |

Not tested on the real project: **NOT TESTED** (would require a Crowdin project mutation).

Rule: canonical locale comes from the Crowdin language's `locale` field, normalized by
`canonicalizeLocale`; family grouping uses `languageFamilyKey`. No language is merged by name similarity.

## D. UI messages

- Crowdin project phrases: 13,229 total.
- `en`: 12,916 translated/approved; `vi`: 1,370 translated/approved.
- The other 9 languages: 0 translated, 0 approved.

The website's own UI strings live in `src/lib/i18n.ts` (`vi`, `en`, `zh` catalogues). There is no
separate Crowdin file for UI messages, so Crowdin translation progress does not measure UI-string
coverage for the 9 languages. While those languages have 0 usable game-content strings they are not
selectable, so there is no user-visible fallback risk today.

Status: **BLOCKED by data**, not by code. Unblock: translate content (and optionally add UI
catalogues) for a language until its exported files contain usable strings; the registry then marks
it ready automatically. No fake translations were created and nothing was auto-approved.

LQA: placeholder/HTML/Unicode checks run in the existing Crowdin validator
(`scripts/crowdin/validate-translations.mjs`). No LQA pass is claimed for untranslated languages.

## E. Public tunnel

Layer 1 — application (local `127.0.0.1:3001`): **PASS**. All routes 200, TTFB 0.02–0.46 s.

Layer 2 — zrok/OpenZiti: the reserved share process had died. Its supervisor PID file pointed at a
dead process (PID 10442/1231 not running), and the public URL returned 502 on 6 consecutive probes
(13:21Z). The supervisor was restarted once; after that the share answered again
(`zrok share reserved sisyphus`, elapsed ~14 s at check). Earlier logs also show OpenZiti edge-router
latency timeouts and connection aborts. The supervisor script exists but was not running, so the
tunnel did not self-heal; this is now an operational finding, not an application bug.

Layer 3 — public HTTP: 200 when the share is up; TTFB 1.0–5.9 s (tunnel overhead); one 20 s timeout
with a partial 622 KB body was observed after restart, followed by successful retries
(200, full 914 KB body). TLS verifies (`ssl_verify_result=0`). DNS tooling (`nslookup`) is not
installed in Termux; resolution itself works because requests complete.

Classification: application **PASS**; tunnel **FAIL (reproducible 502 while the share process is
dead)**, recovered by restarting the existing supervisor. No DNS, domain, hosting, or tunnel
architecture was changed. Recommended follow-up (owner decision): supervise
`zrok-public-supervisor.sh` from the same watcher/host script so it restarts automatically.

## F. Regression

| Check | Result |
| --- | --- |
| `npm run check` | **PASS** (0 errors, 0 warnings) |
| `npm test` | **PASS** (73 passed, 1 skipped, 0 failed) |
| `npm run data:build` | **PASS** |
| `npm run data:validate` | **PASS** |
| `npm run build` | **PASS** |
| Browser Visual QA | **PASS scopes** (47/47 checks across 5 viewports in v2; DET-004/DET-006 fixed locally) |
| Production watcher | **PASS** (auto-deployed `b368226`, `7e35a1e`, `ab9689f`) |

## Conclusion

| Blocker | Classification | Next action |
| --- | --- | --- |
| Scheduled Crowdin run after enable | **BLOCKED** | Wait for GitHub scheduler or approve an external dispatcher |
| Live Crowdin language removal/disable | **NOT TESTED** | Use a test project (PR #27 path) with owner approval |
| Live duplicate locale spelling | **NOT TESTED** | Same test-project path |
| UI messages for 9 languages | **BLOCKED by data** | Translate content/UI; registry auto-promotes when usable |
| Public tunnel reliability | **FAIL when share dies; PASS after supervisor restart** | Owner decision: supervise the zrok supervisor |

No blocker was hidden behind a manual run or a fixture. The parts that are proven PASS
(dropdown, registry, EN/VI pipeline, watcher, production DOM) were not rebuilt.
