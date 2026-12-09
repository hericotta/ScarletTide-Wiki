# Deployment Automation Investigation

Status: **BLOCKED / NOT IMPLEMENTED** · Date: 2026-12-09 · Base commit: `656a25a`.

## Current production mechanism

- Production runs on Termux/Android under `~/ScarletTide-Wiki/.runtime/production/`.
- `supervisor.sh` keeps an adapter-node server alive on `127.0.0.1:3001`.
- `zrok-public-supervisor.sh` keeps the reserved public share `https://sisyphus.share.zrok.io` pointed at `127.0.0.1:3001`.
- Deployment in this cycle was performed locally: build from commit `656a25a`, back up the old build, replace the build, restart the app supervisor, verify local routes and public routes.
- Deployed metadata: `~/ScarletTide-Wiki/.runtime/production/deployed-commit.json`.

## What GitHub Actions can currently reach

GitHub-hosted runners can reach the public internet, but they cannot reach the Termux supervisor:

- No self-hosted runner is registered: GitHub API reports `total_count: 0`.
- The zrok share exposes the public **application** over HTTP; it is not an authenticated deployment control plane.
- There is no inbound SSH or authenticated deployment endpoint into the Termux device.
- No deployment credentials are stored in the repository or workflow.

## Options evaluated

| Option | Security | Feasibility | Decision |
| --- | --- | --- | --- |
| Self-hosted GitHub Actions runner on Termux | Good if restricted to a protected environment, least-privilege labels and manual approval | Technically possible; requires runner registration token, persistent supervision, workspace isolation and secret hygiene | **Recommended next step**, not implemented |
| Authenticated deployment endpoint (mTLS/HMAC) behind the existing tunnel | Good only with a real auth design, replay protection and audit log | Requires a new local agent/service and a new authenticated route; risks exposing production | **Rejected for now**; would change the tunnel surface and needs explicit approval |
| Public unauthenticated webhook | Unacceptable | Easy but unsafe | **Rejected** |
| Duplicate server/tunnel | Unacceptable | Would create conflicting production | **Rejected** |
| Manual local deployment (current) | Good: human/agent on the device, no remote attack surface | Operationally manual | **In use** |

## Recommended architecture (when approved)

1. Install a GitHub Actions runner on the Termux host with labels `self-hosted`, `termux`, `production`.
2. Scope the runner to this repository only.
3. Put the deployment job behind a GitHub `production` Environment with required reviewers and a concurrency group (`deploy-production`, `cancel-in-progress: false`).
4. The job checks out the exact commit, builds, backs up the current build, swaps atomically, restarts the existing supervisor and runs the read-only production probe.
5. Store no production secrets in the workflow; the runner uses the local `.env` already present on the device and never prints it.
6. Keep the existing zrok tunnel and supervisor; do not create a second tunnel.
7. Keep a known-good build directory for rollback.

## Exact blockers

- No registered self-hosted runner (`total_count: 0`).
- No secure inbound control channel to the Termux host.
- The public zrok share is an application endpoint, not a deployment endpoint.
- Installing a runner / changing production access requires explicit approval and secure registration-token handling.
- Public availability is intermittent (502/DNS/timeouts observed), so deployment verification must remain `BLOCKED` or `DEGRADED` when the tunnel is unhealthy.

## Acceptance status

- Investigation: **COMPLETE**.
- Secure automation: **BLOCKED**, not claimed as done.
- Current deployment path: **manual/local, verified**.
