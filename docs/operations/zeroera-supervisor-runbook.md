# ZeroERA supervisor runbook

## Commands

```bash
bash scripts/operations/zeroera-supervisor.sh start
bash scripts/operations/zeroera-supervisor.sh status
bash scripts/operations/zeroera-supervisor.sh health
bash scripts/operations/zeroera-supervisor.sh recover
bash scripts/operations/zeroera-supervisor.sh logs supervisor|app|zrok|watcher
bash scripts/operations/zeroera-supervisor.sh stop     # supervisor only; services keep running
bash scripts/operations/zeroera-supervisor.sh restart
npm run ops:status
npm run ops:watchdog
```

Environment overrides: `ZEROERA_STATE_DIR` (default `$ROOT/.runtime/production`),
`ZEROERA_OPS_DIR`, `ZEROERA_PRODUCTION_PORT` (3001), `ZEROERA_WATCHDOG_INTERVAL` (60),
`ZEROERA_MAX_RESTARTS` (5), `ZEROERA_ENV_FILE`, `ZEROERA_DATA_DIR`.

Production state lives in the production checkout's `.runtime/production`. When running the
supervisor from another worktree, set `ZEROERA_STATE_DIR` to that directory.

## What to do when something is down

| Symptom | Action |
| --- | --- |
| Local 3001 down, public down | `recover` (app first, then zrok). Do not start a duplicate server manually. |
| Local 200, public 502/timeout | Tunnel problem. `recover` restarts only the zrok supervisor; never restart the app for this. |
| Watcher down | `recover` starts it; it resumes from deployed SHA without deploying. |
| Stale PID files | The supervisor verifies liveness + cmdline; dead PIDs are ignored/replaced. |
| Repeated failures | After `ZEROERA_MAX_RESTARTS` the state becomes `FAILED`; read `zeroera-supervisor.log`, fix the cause, then `start` again. |

## Scheduling watchdog

`npm run ops:watchdog` exits `2` when no successful Crowdin sync happened within
`--max-age-minutes` (default 45). It never dispatches anything. To enable external dispatch the
owner must authorize one credential with `actions:write` on this repository only; the scheduler
then calls:

```bash
gh workflow run crowdin-sync.yml --ref main -f mode=sync
```

with a time-window idempotency check (skip if a successful sync already ran inside the window).

## Termux:Boot (OWNER SETUP REQUIRED)

Termux:Boot is **not installed** on this device (`pm path com.termux.boot` is empty, no
`~/.termux/boot` directory). Boot automation is therefore **not active**.

One-time owner steps:

1. Install Termux:Boot from F-Droid (same signature family as Termux).
2. Open Termux:Boot once so Android registers it, and exempt Termux from battery optimisation.
3. Install the boot script:

```bash
mkdir -p ~/.termux/boot
cp scripts/operations/termux-boot-zeroera.sh ~/.termux/boot/00-zeroera
chmod +x ~/.termux/boot/00-zeroera
```

4. Reboot once and verify with `zeroera-supervisor.sh status` plus a public probe.

Validate the installation without starting anything first:

```bash
bash scripts/operations/termux-boot-zeroera.sh --preflight
```

It must print `ok` for the supervisor script, both production supervisor scripts, the env file,
and normalized data. The script resolves the deploy worktree first, pins
`ZEROERA_STATE_DIR` to the production state directory, checks files with `-f` (repo scripts are
mode 600, not executable), and logs failures to `.runtime/production/zeroera-boot.log`.
Boot persistence is **not** classified PASS until a real reboot is followed by verified recovery
(activation check: `zeroera-supervisor.sh status` shows overall HEALTHY after that reboot).

No root is required and no Android security setting is bypassed by this script.
