# Cloudflare 1033 diagnosis and tunnel recovery

Date: 2026-12-07  
Host: Android Termux, SvelteKit production server, Cloudflare Quick Tunnel

## Symptom

The public ZeroERA Wiki hostname returned Cloudflare Error 1033. Error 1033
means Cloudflare could not find an active Tunnel Connector for the hostname.

## What was actually running

The initial diagnostic did **not** restart anything:

| Component | State |
| --- | --- |
| SvelteKit app | running, pid alive |
| Local `127.0.0.1:3000` | HTTP 200 |
| cloudflared | running, pid alive |
| Tunnel HA connections | 1 |
| Public URL from device | HTTP 200 at diagnosis time |
| Server supervisor | running |
| Tunnel supervisor | did not exist yet |

The cloudflared log showed repeated QUIC connection losses:

```text
ERR Serve tunnel error ... timeout: no recent network activity
INF Retrying connection in up to 2s
INF Registered tunnel connection ...
```

These repeated reconnect cycles on the Android mobile-data network explain
transient 1033 responses: during a gap with no registered connector, Cloudflare
has nowhere to send the request. The SvelteKit server was not down.

The Quick Tunnel hostname had not changed while the cloudflared process stayed
alive. It changes when cloudflared is restarted.

## Root cause

**Tunnel connector instability, not a SvelteKit outage.**

Contributing conditions:

- Android mobile-data network transitions and QUIC idle timeouts.
- cloudflared was running as a single detached process with no supervisor.
- The tunnel hostname was stored but not updated by any watchdog.
- There was no independent tunnel status or restart counter.

The 1033 was intermittent. It could not be attributed to an Android process
kill from the available logs; the cloudflared process was alive at diagnosis
time.

## Repair and recovery improvements

The existing hosting script was extended:

1. **Independent tunnel supervisor**
   - Starts and monitors cloudflared.
   - Restarts cloudflared after an unexpected exit with 5–60 second bounded
     backoff.
   - Treats zero active connectors for three consecutive 30-second checks
     (90 seconds) as failure and replaces cloudflared.
   - Records restart counts and timestamps.
2. **Server supervisor health check**
   - Keeps the existing process restart behavior.
   - Adds HTTP health monitoring: three failures 30 seconds apart terminate the
     hung process for a supervised restart.
3. **URL tracking**
   - Writes every new Quick Tunnel URL to `.runtime/public-url`.
   - Appends old/new values to `.runtime/url-changes.log`.
   - Removes a dead URL instead of leaving a stale 1033 hostname.
4. **Structured status**
   - `status` now emits JSON for server, tunnel, connector count, public URL,
     recovery counters, last health success/failure, recent errors, and issue
     codes.
   - `status --human` preserves a concise terminal view.
5. **Log preservation**
   - Logs append across restarts and rotate at 5 MiB instead of being truncated.

## Verification

- Killed cloudflared while the tunnel supervisor was running.
- The supervisor started a replacement cloudflared.
- `tunnel-restarts` incremented to 1.
- A new Quick Tunnel URL was written to `.runtime/public-url`.
- The old hostname returned HTTP 530 (the 1033-class failure); it was not
  reported as working.
- Killed the SvelteKit process.
- The server supervisor restarted it; `server-restarts` incremented to 1.
- `recover` on healthy processes did not create duplicates or change the URL.
- A full `down` → `up` cycle stopped both supervisors and restarted both without
  duplicate processes; the new URL was written and externally reachable.
- `node scripts/check-public-access.mjs` passed: HTTPS routes, static WebP,
  security headers, admin redirect, unauthenticated admin rejection, and a
  Secure/HttpOnly admin session.
- Direct access from the device network address to port 3000 was refused.

## Current URL

Always read the current value; do not reuse an old Quick Tunnel URL:

```sh
scripts/zeroera-local-hosting.sh url
# or
cat .runtime/public-url
```

## Remaining Android limitations

- Quick Tunnel URLs are temporary and have no uptime guarantee.
- Android can still kill Termux under memory or battery pressure.
- Users may manually set Termux battery usage to Unrestricted and keep the
  Termux notification visible. No Android system setting was changed here.
- Mobile-network transitions can still interrupt the tunnel; the supervisor
  recovers the process, but a restart changes the hostname.
- A stable hostname still requires a Cloudflare account, a domain, DNS access,
  and a named tunnel. Those external account actions were not performed.
- This phone is not a 24/7 server.
