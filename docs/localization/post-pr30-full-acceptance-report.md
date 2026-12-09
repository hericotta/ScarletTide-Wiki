# Post-PR #30 gap closure & full acceptance report

Date: 2026-12-09
Repository: `hericotta/Sisyphus-Deck` · Production branch: `main`
Starting point: `7e35a1e` (PR #30) · Crowdin project `950551` (`sca-tid-zeroera`)
Production: `127.0.0.1:3001`, public `https://sisyphus.share.zrok.io`

Statuses use exactly one of **PASS / FAIL / BLOCKED / NOT TESTED / UNVERIFIABLE / MOCK TESTED** per item.
This report closes what was closable with evidence and keeps the rest scoped; it does not claim FULL PASS.

## A. Accessibility — LanguageSelector (TASK 3)

Focus model (unchanged architecture): native focus on selectable `<a role="option">`
links; disabled options are non-focusable `<div>`s. No roving tabindex and no
`aria-activedescendant` were introduced — arrow keys move real focus between links.

**Reproduction before fix** (extended `qa/scripts/language-selector-qa.mjs` against
production `7e35a1e`): **39 PASS / 8 FAIL** — the 8 failures were exactly the two GAPs:
Escape from first/middle/last option left focus on `<body>` (4 checks incl. mobile),
and ArrowDown/ArrowUp never moved focus (4 checks incl. mobile).

**Fix** (`src/lib/components/LanguageSelector.svelte`):
- ArrowDown/ArrowUp on the listbox move focus to the next/previous selectable
  option, skipping disabled locales, clamped at both ends, `preventDefault` so the
  container does not scroll-jump; focus movement never activates an option.
- ArrowDown/ArrowUp on the trigger open the menu and focus first/last selectable option.
- Escape closes and returns focus to the trigger (guarded with optional chaining for unmount).
- Tab-out closes via `focusout` with `relatedTarget` containment (Tab/Shift+Tab
  traversal itself is native and unchanged).
- `tabindex="-1"` on the listbox (svelte a11y warning eliminated; still 0/0).

**After fix** (real Chromium `headless_shell`, built candidate on a temporary port,
server stopped afterwards): **47 PASS / 0 FAIL / 0 GAP** across desktop + mobile
keyboard suites and all viewports 360×800, 390×844, 768×1024, 1366×768, 1440×900;
no console/page/request errors. Screenshots: `qa/reports/latest/language-selector/`.

| Item | Status |
| --- | --- |
| ArrowDown/ArrowUp movement, skip disabled, clamp both ends | **PASS** |
| Escape from first/middle/last option returns focus to trigger | **PASS** |
| Tab / Shift+Tab traversal unchanged | **PASS** |
| Locale unchanged by arrow/Escape navigation | **PASS** |
| Mobile-viewport keyboard behaviour | **PASS** |
| Console clean | **PASS** |

## B. Scheduled Crowdin trigger (TASK 4)

| Item | Evidence | Status |
| --- | --- | --- |
| Workflow | `.github/workflows/crowdin-sync.yml`, id `444725140`, state `active`; file present on `main` (blob matches) | **PASS** (configuration) |
| Cron | `*/30 * * * *` until PR #35 (`d51422c`, merged ~14:33Z), now `7,37 * * * *` (still every 30 min, off-boundary) | **PASS** (configuration) |
| Repo/default branch | public, not a fork, not archived/disabled, default `main`, `CROWDIN_SYNC_ENABLED=true`, Actions permissions enabled | **PASS** (configuration) |
| Job gating | `if: github.event_name != 'pull_request'`; gate maps schedule→sync mode; concurrency `cancel-in-progress: false` (queues, never cancels) | **PASS** (configuration) |
| Actual scheduled runs | API `runs?event=schedule` total = **3**; latest `48228898706` 2026-12-09T04:29:47Z (real pre-v2 sync). No schedule run since, across ~20 missed slots incl. the first `7,37` slots (15:07Z; 15:37Z checked at report time). All other event types (push/PR/dispatch) run normally | **BLOCKED** |
| Manual dispatch sync | e.g. `48312731809`, `48325308997` success — proven repeatedly, **not** counted as schedule evidence | **PASS** (manual path only) |
| Watchdog | `scripts/operations/crowdin-schedule-watchdog.mjs` (PR #35) classifies recency of successful syncs; verdict HEALTHY after the manual mutation-cycle syncs. It does not dispatch and cannot create `schedule` events | **PASS** (detector), schedule itself **BLOCKED** |

Root-cause honesty: every repository-side cause was checked and eliminated (workflow
active, correct cron, on default branch, correct gating, variables set, no
cancellation). The remaining cause is GitHub's scheduler not emitting events for this
repository; no code change in this repo can force it, and none was faked. Note also:
automation-branch PR runs now arrive as `action_required` and needed an explicit
owner approve (`POST .../runs/{id}/approve`) before CI would run — observed on
PRs #33/#36 during §D. Unblock condition: GitHub fires a `schedule` run (keep
observing at :07/:37), or the owner approves an external dispatcher. Manual path stays proven.

## C. deploy_once data pipeline (TASK 5)

Survey finding: `deploy_once` built the app in the deploy worktree but never ran
`data:build`; candidate and production read normalized data from the watcher
checkout (`$ROOT/data/normalized`), so new code could ship with stale data.
Raw tables (`/database`) were likewise read from the watcher checkout's cwd.

Fix in `scripts/production-auto-deploy.sh` (+ `TABLE_DIR` env support in
`src/lib/server/data.ts`), in the required order:
`ensure_worktree(target) → install_deps → data:build → data:validate → app build →
candidate (DATA_DIR/TABLE_DIR from worktree) → asset identity → route/PID probes →
promotion (build + `data/` + `raw-tables/` copied together) → restart with
DATA_DIR/TABLE_DIR env → deployed SHA`. Rollback therefore restores paired data
automatically. No-op cycles still short-circuit before any build.

Regression (`tests/production-watcher.test.mjs`, now 14 tests): success ordering
asserts data built before app and promoted with paired data; `data:build`,
`data:validate`, app-build, and candidate failures each leave production build,
data, and deployed SHA untouched with distinct `lastResult` values; restart failure
rolls back build **and** data; no-op runs zero npm builds. **14/14 PASS.**
Full suite after change: `check` 0/0, `npm test` 79 pass/1 skip, `build` PASS,
`data:build` PASS, `data:validate` PASS (2 pre-existing warnings).

| Item | Status |
| --- | --- |
| data:build + validate before app build/promotion | **PASS** |
| Candidate uses target-commit data | **PASS** |
| Failure leaves production + deployed SHA untouched | **PASS** |
| Rollback restores paired data | **PASS** |
| No-op cycle runs no builds | **PASS** |

Note: production already runs a unified supervisor from PR #35 on newer commits;
this pipeline change does not alter candidate identity logic from PR #30.

## D. Crowdin production mutation (TASK 6)

Preconditions verified before mutating: API read snapshot (11 targets
`fr,de,it,ja,ko,pt-PT,ru,en,vi,id,th`, source `zh-CN`), least-impact choice =
**add** a brand-new language with zero translations (`es-ES`; id `es` returns 404,
correct id is `es-ES`), EN/VI untouched, restore = re-edit to the exact snapshot list.

Executed cycle (all real, no fixtures):
1. `edit_project` + `es-ES` → API confirms 12 targets, EN/VI intact. **PASS**
2. `workflow_dispatch` sync `48312731809` success → PR #33 (after owner-approve of
   `action_required` runs) merged `5f3843f` → registry 12 configured / 2 ready →
   watcher deployed → dropdown contained `es-ES` (disabled), H1 EN `Ridon`. **PASS**
3. Restore: `edit_project` back to the exact 11 ids → sync `48325308997` success →
   PR #36 merged `f495c49` → registry back to 11 / 2 / 2 → deployed → dropdown
   12 options (11 + source), `hasEs=false`, EN `Ridon` / VI `Rydon` intact. **PASS**

No translation data was deleted (added language had none; EN/VI never modified).
This supersedes the "mutation: none" stance in `remaining-blockers-closure-report.md`
(PR #32) for the add/remove-target-language case specifically: live addition **and**
live removal are now both measured **PASS** with exact restore. Duplicate-locale-spelling
on the real project remains **NOT TESTED** (would require adding a second regional
variant of an existing family; the fixture path stays MOCK TESTED).

## E. Android device & listen-ownership (TASK 7)

This host is the Android device (Termux, `aarch64`); there is no adb-attached second
device (`adb` absent). All browser QA in §A ran in real Chromium (`headless_shell`)
on this physical Android hardware — device/browser execution **PASS** in that scoped
sense; physical touch/keyboard interaction on a handset browser remains **NOT TESTED**.

Listen-ownership rechecked: `ss` absent, `/proc/net/tcp` permission-denied,
`netstat` reports no AF_INET support. Per-PID socket ownership stays **UNVERIFIABLE**
on this Android environment (documented, logged by the watcher; mitigated by bind
pre-check + PID liveness + asset identity). No root was requested.

## F. Production & tunnel (TASK 8, §9)

- Deployed SHA at report time: `f495c49` (then newer main commits auto-deploy on the
  300 s watcher loop; verify via `scripts/production-auto-deploy.sh status`).
  Watcher PID `32487` at cycle start (single watcher/supervisor/server/zrok share).
- Local app layer: **PASS** — 5/5 samples HTTP 200, TTFB 0.12–0.51 s, identical
  266,877-byte bodies.
- Public layer: **PASS (degraded latency)** — 5/5 HTTP 200, identical byte size,
  TTFB 1.8–10.8 s vs local ≤0.51 s. Classification: tunnel latency, not application.
- Incident folded in from PR #32: the zrok share process had died (~13:21Z, public
  502s) and only recovered when its existing supervisor was restarted — tunnel
  supervision gap is an owner follow-up (PR #35 unified supervisor work is the vehicle);
  no DNS/hosting/tunnel configuration was changed here, and the app was never
  redeployed to chase a tunnel symptom. One candidate build was `Killed` under
  concurrent-session memory pressure at 14:22Z; production stayed untouched and the
  next cycle deployed normally — failure-safety evidence, not a regression.

## Verdict

| DoD item | Status |
| --- | --- |
| Two accessibility GAPs fixed + browser-tested | **PASS** |
| Scheduled run after v2 with real `schedule` event | **BLOCKED** (GitHub scheduler; §B) |
| deploy_once guarantees data build+validate before promotion | **PASS** |
| Crowdin mutation tested safely (or owner exclusion) | **PASS** (add+remove cycle, exact restore, §D) |
| Android physical-device QA | **NOT TESTED** (physical interaction; on-device Chromium PASS scoped, §E) |
| Listen-ownership evidence or explicit unverifiable record | **UNVERIFIABLE** (recorded, §E) |
| Public tunnel classified correctly | **PASS** (§F) |
| Regression | **PASS** |
| Production candidate / no production regression | **PASS** |

**Overall: SCOPED PASS.** Remaining blockers are external (GitHub scheduler) or
scope decisions (physical handset interaction), not hidden failures. FULL PASS
requires a real post-v2 `schedule` run and a physical-device interaction pass.
