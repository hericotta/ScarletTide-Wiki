# Termux production watcher

The production site runs from `main` as a supervised Node process on
`127.0.0.1:3001`, published through the existing reserved zrok share
`sisyphus`. `scripts/production-auto-deploy.sh` keeps that process on the
latest `origin/main` commit without systemd.

## Commands

Run from the production checkout (or a clean worktree whose `.runtime/production`
points at the real production state):

```bash
scripts/production-auto-deploy.sh start     # start the background watcher
scripts/production-auto-deploy.sh status    # structured status JSON
scripts/production-auto-deploy.sh stop      # stop the watcher (production keeps running)
scripts/production-auto-deploy.sh once      # one deploy cycle, no daemon
```

The watcher is a `setsid` background process with a PID file, an advisory
`flock`, and a stop file. `start` refuses to create a second instance while the
recorded PID is alive. `status` reports a stale PID as `watcherRunning: false`.
Every child the watcher spawns (npm builds, candidate server, application
supervisor) closes the flock fd (`9>&-`): locks are tied to the open file
description, so an inheriting long-lived child would keep the deployment lock
held forever if the watcher died mid-deploy. Startup logs
`event=watcher-start root=… head=…`, and `status` reports `watcherRoot` /
`watcherHeadSha`, so a stale worktree script controlling deployment is visible
immediately. Keep the executing checkout (`ZEROERA_WATCHER_ROOT` under the
unified supervisor) at or beyond the production baseline.

## Safety properties

- It only deploys when `origin/main` differs from `.runtime/production/deployed-sha`.
- Before the app build, the deploy worktree runs `data:build` and `data:validate` from the target commit; failures (`data-build-failed` / `data-validation-failed`) leave production untouched. The candidate reads `DATA_DIR`/`TABLE_DIR` from that worktree, promotion ships normalized data and raw tables inside the build directory (`build/data`, `build/raw-tables`) so rollback restores paired data, and restart injects `DATA_DIR`/`TABLE_DIR` for the supervised server. Regression coverage: `tests/production-watcher.test.mjs` (14 tests).
- A build or candidate health check failure leaves the running production build untouched.
- The current build is moved to `build.previous-<timestamp>` before replacement; a failed restart restores it.
- The candidate server binds an ephemeral port whose bindability is proven immediately before startup (`port_is_bindable`), so an unrelated process on a fixed port cannot produce a false health pass. An occupied forced port (`ZEROERA_CANDIDATE_PORT`) fails the deployment at once. The candidate's exact PID is recorded and re-verified after every probe; where the platform allows it (`ss` or readable `/proc/net/tcp`), listen-socket ownership by that PID is also required — on Termux/Android it is unavailable and logged as unverifiable. Candidate output goes to a dedicated log so `EADDRINUSE` is detected explicitly, and the served immutable asset's SHA-256 must match this build's asset bytes before any swap. Regression coverage: `tests/production-watcher.test.mjs`.
- It never starts the zrok tunnel; the existing `zrok-public-supervisor.sh` owns the reserved share.
- It refuses to start a duplicate app server if port 3001 is still occupied or an orphan supervisor exists.
- The deployed SHA is written only after the production health check succeeds.
- Builds are bounded by `ZEROERA_BUILD_TIMEOUT` (default 900 seconds).

## Status fields

`status` prints JSON with:

| Field | Meaning |
| --- | --- |
| `watcherPid`, `watcherRunning` | Live watcher process, not just a stale PID file |
| `watcherRoot`, `watcherHeadSha` | Checkout whose script is executing, and its short HEAD (or `unknown`) — misalignment diagnostic |
| `intervalSeconds` | Poll interval (`ZEROERA_DEPLOY_INTERVAL`, default 300) |
| `deployedSha`, `originMainSha`, `upToDate` | Deployed vs remote commit |
| `localProductionHttp` | Local health response from port 3001 |
| `publicUrl` | Existing reserved zrok URL |
| `registryUpdatedAt` | Crowdin language registry timestamp |
| `translationSyncAt` | Last Crowdin translation sync timestamp |
| `lastBuildResult`, `lastHealthCheck` | Latest build and health outcomes |
| `lastDeployAt`, `lastDeploySha`, `lastError`, `lastResult` | Latest deployment state |
| `lastLog` | Final log line for quick inspection |

State is stored in `.runtime/production/auto-deploy-state.json`; the full log is
`.runtime/production/auto-deploy.log`. No token or credential is written to
either file.

## Environment overrides

| Variable | Default | Purpose |
| --- | --- | --- |
| `ZEROERA_DEPLOY_INTERVAL` | `300` | Seconds between checks |
| `ZEROERA_DEPLOY_WORKTREE` | `$HOME/.zeroera-production-deploy` | Clean detached build worktree |
| `ZEROERA_BUILD_TIMEOUT` | `900` | Build timeout in seconds |
| `ZEROERA_PRODUCTION_PORT` | `3001` | Local production port |
| `ZEROERA_CANDIDATE_PORT` | ephemeral | Force the candidate health-check port (tests); an occupied port fails the deployment before startup |
| `ZEROERA_ENV_FILE` | `$ROOT/.env` | Env file for the candidate server |
| `ZEROERA_DATA_DIR` | `$DEPLOY_WORKTREE/data/normalized` | Normalized data for the candidate check (built from the target commit) |
| `ZEROERA_TABLE_DIR` | `$DEPLOY_WORKTREE/data/source/game-tables/…` | Raw game tables for the candidate check |

## Known infrastructure limitation

The reserved zrok share can be unreachable when zrok/OpenZiti edge routers are
unhealthy. That is a tunnel/network failure, not an application failure; the
watcher and the local production server keep working. DNS, domain, hosting
provider, and tunnel architecture are not changed to hide it.
