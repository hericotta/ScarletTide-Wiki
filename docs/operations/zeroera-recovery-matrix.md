# ZeroERA recovery matrix

| Failure | Detection | Automatic action | Owner action |
| --- | --- | --- | --- |
| App supervisor dead, local down | Watchdog cycle: PID/cmdline + HTTP != 200 | Start existing `supervisor.sh` once; verify local 200 | If repeated: read `server.log` |
| App child dead, supervisor alive | Child PID/cmdline check | Existing supervisor loop restarts child (5 s backoff) | None unless loop fails |
| Watcher dead/stale PID | PID liveness + cmdline | `production-auto-deploy.sh start` (resumes from deployed SHA; no deploy on restart alone) | None |
| zrok supervisor/share dead, local 200 | PID liveness; public != 200 | Restart only `zrok-public-supervisor.sh`; verify public after | If OpenZiti edge is down: wait/retry (bounded) |
| Local 200, public timeout/502 but share alive | Public probe while local passes | No app restart; bounded zrok restart attempts only | External network/OpenZiti incident |
| Watcher build/candidate fail | Watcher state `candidate-health-failed`/`build-failed` | Production untouched; previous build retained | Fix code/build; watcher retries next cycle |
| Crowdin sync stale > 45 min | `crowdin-schedule-watchdog` STALE | Report only (no dispatch without owner credential) | Authorize external dispatcher or wait for GitHub schedule |
| Empty Crowdin export for enabled language | Registry `usableStrings = 0` | Locale stays unselectable; empty exports pruned | Translate content; registry promotes automatically |
| Consecutive supervisor failures ≥ max | Failure counter | State `FAILED`, logs preserved, stop retrying | Investigate logs, then `start` |

Invariants: never two app servers, never two zrok shares, never deploy without candidate PASS,
never write deployed SHA before health passes, never print secrets in status/logs.
