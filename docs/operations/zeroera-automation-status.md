# ZeroERA automation status (2026-12-09)

| Area | State | Evidence |
| --- | --- | --- |
| Unified supervisor | IMPLEMENTED, running | PID-liveness + cmdline checks; `status` reports HEALTHY when all five services live |
| Deploy watcher supervision | PASS | Auto-deployed `b368226`, `7e35a1e`, `ab9689f`, `0aa79e2` |
| zrok supervision | PASS after restart | Share died once (stale PIDs, 502×6); supervisor restart restored 200 |
| Boot automation | OWNER SETUP REQUIRED | Termux:Boot not installed; boot script prepared and idempotent |
| Crowdin scheduling | BLOCKED (GitHub) | Cron moved to `7,37 * * * *`; 17 missed `*/30` slots; watchdog implemented; external dispatch needs owner credential |
| Language lifecycle | READ PASS / mutation NOT TESTED | API ↔ registry ↔ locale API match (11 configured, 2 ready) |
| Locale normalization | MOCK TESTED | Unit tests incl. pt-PT/pt-pt duplicates |
| UI messages | BLOCKED by data | 9 languages 0 usable strings; not selectable; no fake translations |
| Public tunnel | DEGRADED | Intermittent 502/timeout; local app always 200 |
| Regression | PASS | check 0 errors, tests 73+ pass, data build/validate/build pass |

Machine-readable snapshots: `data/operations/initial-state.json`,
`data/operations/health-state.json` (written by the supervisor; contains no secrets).
