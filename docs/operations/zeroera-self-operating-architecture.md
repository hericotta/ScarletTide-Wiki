# ZeroERA self-operating architecture

```text
                    ┌──────────────────────────────┐
                    │ Crowdin project 950551       │
                    │ zh-CN → targets (API)        │
                    └──────────────┬───────────────┘
                                   │ GitHub Actions (schedule / dispatch)
                    ┌──────────────▼───────────────┐
                    │ crowdin-sync.yml             │
                    │ registry + export + validate │
                    │ prune empty + PR to main     │
                    └──────────────┬───────────────┘
                                   │ squash merge
                    ┌──────────────▼───────────────┐
                    │ main                         │
                    └──────────────┬───────────────┘
                                   │ git fetch (300 s)
┌──────────────────────────────────▼───────────────────────────────────┐
│ Termux host                                                          │
│  zeroera-supervisor.sh (unified, owns nothing directly)              │
│   ├─ production supervisor.sh → Node :3001 (existing build)          │
│   ├─ production-auto-deploy.sh watcher (candidate build/health)       │
│   └─ zrok-public-supervisor.sh → reserved share "sisyphus"           │
│        └─ https://sisyphus.share.zrok.io                              │
└──────────────────────────────────────────────────────────────────────┘
```

## Process lifecycle

1. `zeroera-supervisor.sh start` creates a `setsid` daemon with PID/lock files.
2. Every `ZEROERA_WATCHDOG_INTERVAL` (default 60 s) `ensure_all` runs:
   - app supervisor alive? child alive?
   - watcher alive?
   - local HTTP 200? only then touch zrok.
   - zrok supervisor/share alive?
3. Missing services are started exactly once; duplicates are refused by PID liveness + cmdline ownership.
4. `health-state.json` is rewritten each cycle; `ops:status` aggregates it with Crowdin/watchdog data.

Recovery bounds: `ZEROERA_MAX_RESTARTS` consecutive failures → state `FAILED`, logs preserved, no infinite loop.

## Boot

`scripts/operations/termux-boot-zeroera.sh` is the Termux:Boot entrypoint (not yet installed —
see runbook). It acquires a wake lock if available, then `start` → `recover` → `status`.

## Crowdin scheduling

Native cron was moved off `:00/:30` to `7,37 * * * *` and the trigger event is logged.
This does **not** by itself prove GitHub will fire it. `crowdin-schedule-watchdog.mjs`
classifies freshness from real run history; an owner-authorized external scheduler may
`workflow_dispatch` the existing workflow (never a second sync workflow).

## Deployment

The existing watcher remains authoritative: fetch `origin/main`, compare deployed SHA,
build in a clean detached worktree, candidate health check on an ephemeral port,
asset identity, atomic promotion, deployed SHA written only after health passes,
previous build kept for rollback. Data build/validate run in CI and in the candidate
pipeline via `npm run data:build`/`data:validate` before `npm run build`.

## Human approval boundaries

Automatic: discovery reads, empty-export pruning, registry reconciliation, data build,
candidate build/health, watcher/zrok recovery, status reporting.
Gated: translation upload/edit/approval, locale promotion, production writes
(`CROWDIN_PRODUCTION_WRITES_ENABLED=false` default), destructive Crowdin mutations,
new external accounts/credentials, hosting/DNS changes, paid services.

## Rollback

Previous production builds stay in `.runtime/production/build.previous-*`; the watcher
restores them on restart failure. Stale PID files never start duplicates.
