# Local hosting and secure remote access

Date: 2026-12-07  
Target: Termux on Android, SvelteKit + Rust data engine

## Architecture

```text
Internet
  |
  | HTTPS (Cloudflare edge certificate)
  v
Cloudflare Quick Tunnel  <---- outbound QUIC/HTTP2 ----  cloudflared
                                                        (Termux)
                                                           |
                                                           | HTTP to loopback only
                                                           v
                                              SvelteKit adapter-node
                                              127.0.0.1:3000
                                                           |
                                     +---------------------+---------------------+
                                     |                                           |
                              local JSON/data                           Rust CLI (offline)
                              data/source, data/normalized              tools/zeroera
```

- The public TLS endpoint is Cloudflare.
- The origin listens only on `127.0.0.1:3000`.
- `cloudflared` forwards requests to the loopback origin.
- The Rust engine has no network listener and is never exposed.
- Data and assets stay on the Android device.

## Current access

The current URL is provider-generated:

```sh
scripts/zeroera-local-hosting.sh url
```

It is read from `.runtime/public-url`. The URL is a `*.trycloudflare.com` Quick
Tunnel hostname and changes when the tunnel restarts. It is not a stable domain.

## Prerequisites

```sh
node --version          # 24.x
cloudflared --version   # installed
curl --version
```

The production build must exist:

```sh
npm run build
```

Admin authentication must be configured:

```sh
node scripts/setup-local-admin-auth.mjs
```

This writes a scrypt password verifier and a 32-byte session secret to `.env`
(mode 600). The generated one-time password is written to
`.runtime/admin-password.txt` (mode 600, gitignored). Save it in a password
manager and delete the file when no longer needed. The password is never printed
by the setup script.

## Start and stop

Combined start:

```sh
scripts/zeroera-local-hosting.sh up
```

This:

1. starts a supervised production server on `127.0.0.1:3000`,
2. waits for the local health check,
3. starts the Cloudflare Quick Tunnel,
4. writes the public URL to `.runtime/public-url`.

Show the URL:

```sh
scripts/zeroera-local-hosting.sh url
```

Health check:

```sh
scripts/zeroera-local-hosting.sh health
node scripts/check-public-access.mjs
```

The second command checks HTTPS, public routes, a static asset, the admin
redirect, an unauthenticated admin action, and (when the password file exists)
a Secure/HttpOnly admin session. It never prints the password or cookie.

Stop everything:

```sh
scripts/zeroera-local-hosting.sh down
```

## Separable operation

The site works locally without a tunnel.

```sh
# App only
scripts/zeroera-local-hosting.sh start
scripts/zeroera-local-hosting.sh status          # structured JSON
scripts/zeroera-local-hosting.sh status --human  # concise text
scripts/zeroera-local-hosting.sh health
scripts/zeroera-local-hosting.sh stop
scripts/zeroera-local-hosting.sh restart

# Tunnel only (requires a healthy local app)
scripts/zeroera-local-hosting.sh tunnel-start
scripts/zeroera-local-hosting.sh tunnel-stop

# Recover only unhealthy components; does not duplicate healthy processes
scripts/zeroera-local-hosting.sh recover
```

`status` reports the server process, local HTTP health, tunnel process,
tunnel supervisor, active connector count when the cloudflared metrics endpoint
is available, current public hostname, last health success/failure, restart
counters, and recent error lines. `host:status` emits the same JSON.

Logs:

```sh
scripts/zeroera-local-hosting.sh logs app
scripts/zeroera-local-hosting.sh logs tunnel
scripts/zeroera-local-hosting.sh logs supervisor
scripts/zeroera-local-hosting.sh logs tunnel-supervisor
```

Log files live under `.runtime/`:

- `app.log`
- `cloudflared.log`
- `supervisor.log`
- `tunnel-supervisor.log`
- `url-changes.log`

Runtime files are gitignored by `.runtime/.gitignore`. Logs are appended, not
truncated on restart; a log larger than 5 MiB is rotated to a timestamped file.

## Structured status

`status` emits JSON with these top-level objects:

- `server`: app PID, supervisor PID, running/supervisor flags, HTTP health, host,
  port.
- `tunnel`: cloudflared PID, supervisor PID, running/supervisor flags, active
  connector count when metrics are available, connected flag, public URL.
- `recovery`: server and tunnel restart counters plus last restart timestamps.
- `health`: last check, last success, last failure, and the current public HTTP
  status code.
- `recentErrors`: the last five matching error lines from app, tunnel, and
  server-supervisor logs.
- `issues`: machine-readable problem codes such as `server-process-down`,
  `tunnel-no-active-connector`, or `public-http-502`.

Use `status --human` for a concise terminal view.

## Process behavior

- The app runs in production mode with `NODE_ENV=production`.
- The server supervisor restarts the app after an unexpected exit with bounded
  backoff (2–10 seconds). It also terminates the app after three consecutive
  local HTTP health failures 30 seconds apart (90 seconds unhealthy).
- The tunnel supervisor restarts `cloudflared` after an unexpected exit with
  bounded backoff (5–60 seconds). It also terminates cloudflared after three
  consecutive checks with zero active tunnel connectors (90 seconds).
- The tunnel supervisor writes the new Quick Tunnel URL to
  `.runtime/public-url` whenever the hostname changes and appends the old/new
  values to `.runtime/url-changes.log`.
- Health checks run every 30 seconds while a supervisor is active. This is a
  low-power interval, not a busy poll.
- `SIGTERM` stops the processes; the script escalates to `SIGKILL` only after a
  grace period.
- The Termux wake lock is acquired while hosting runs and released on `down`.
- The tunnel is independent of the app process. If the tunnel stops, local
  access continues. If the app stops, the tunnel supervisor stays alive but the
  public site returns an origin error until the server supervisor restarts it.

## Server environment

The hosting script sets:

| Variable | Value / purpose |
| --- | --- |
| `HOST` | `127.0.0.1` |
| `PORT` | `3000` |
| `NODE_ENV` | `production` |
| `PROTOCOL_HEADER` | `x-forwarded-proto` |
| `HOST_HEADER` | `host` |
| `ADDRESS_HEADER` | `CF-Connecting-IP` |
| `BODY_SIZE_LIMIT` | `8M` |
| `SHUTDOWN_TIMEOUT` | `30` seconds |

`ADMIN_PASSWORD_HASH` and `ADMIN_SESSION_SECRET` are loaded from `.env` by
`node --env-file`. The script refuses to start if they are missing, invalid, or
the secret is shorter than 32 bytes.

## Domain and stable hostname

No domain, Cloudflare account, tunnel credential, or DNS record is configured on
this device. The Quick Tunnel is the current working solution.

For a stable hostname, the user must complete external account actions:

1. Create or sign in to a Cloudflare account.
2. Add a domain and complete DNS setup.
3. Authenticate cloudflared:
   `cloudflared tunnel login`
4. Create a named tunnel:
   `cloudflared tunnel create zeroera-wiki`
5. Route DNS:
   `cloudflared tunnel route dns zeroera-wiki wiki.example.com`
6. Create a Cloudflare tunnel configuration with the desired hostname and
   service `http://127.0.0.1:3000`.
7. Run the named tunnel instead of the Quick Tunnel.

For a stable hostname, also set the public origin for SvelteKit:

```sh
export ORIGIN=https://wiki.example.com
```

The ORIGIN value must match the public HTTPS URL so form actions and cookies
behave correctly. Do not invent a domain or claim it is configured.

## HTTPS

- Public HTTPS is provided by Cloudflare for both Quick and named tunnels.
- The origin connection is HTTP over the loopback interface; it is not exposed
  to the network.
- `PROTOCOL_HEADER` and `HOST_HEADER` let adapter-node derive the public HTTPS
  origin from Cloudflare's forwarded headers.
- Verified through the tunnel: `/admin` redirects to the HTTPS login URL and
  the admin session cookie is `Secure`, `HttpOnly`, and `SameSite=Strict`.

## Authentication and admin protection

- `/admin` requires a valid signed session when auth is configured.
- Admin JSON/ZIP inspection actions reject unauthenticated requests.
- The raw-table API is intentionally public and read-only.
- `.env` must remain mode 600 and must never be committed.
- The tunnel exposes the same routes as localhost. Do not add an unauthenticated
  admin mutation endpoint.

To rotate the admin password later, generate a new verifier locally without
committing or logging the password:

```sh
read -s ADMIN_PASSWORD
export ADMIN_PASSWORD
npm run admin:hash
unset ADMIN_PASSWORD
```

Replace `ADMIN_PASSWORD_HASH` in `.env`, restart the app, and keep
`ADMIN_SESSION_SECRET` strong. Rotating the session secret invalidates existing
sessions.

## Android / Termux reliability

- Keep Termux installed in internal storage, not on removable storage.
- Use `termux-wake-lock` while hosting; the script does this automatically.
- Android battery optimization can still stop Termux. If the user wants longer
  uptime, they must manually set Termux to **Unrestricted** battery usage in
  Android settings (App info → Battery → Unrestricted) and avoid "force stop".
  The script does not change system settings.
- Keep the Termux notification visible; Android is more likely to keep a
  foreground service alive.
- Network transitions (Wi-Fi to mobile data, airplane mode, Android doze) can
  interrupt the tunnel. `cloudflared` reconnects, and the tunnel supervisor
  replaces a connector that stays dead for 90 seconds. A cloudflared restart
  changes the Quick Tunnel URL.
- A Cloudflare 1033 page means the tunnel connector was unavailable; it does
  not prove that SvelteKit is down. Check `status` before restarting anything.
- The tunnel is outbound-only, so no router port forwarding is required.
- Do not expect 24/7 availability from a phone. If the device sleeps, loses
  network, or Termux is killed, remote access stops.
- Use `ifconfig` only for diagnostics; never expose the internal port on a LAN
  interface.

## Recovery

| Symptom | Safe action |
| --- | --- |
| Cloudflare 1033 | Run `status`. The tunnel supervisor should restore a dead connector. If the URL changed, use `.runtime/public-url`. |
| Local page fails | Run `status`; inspect `.runtime/app.log`; the server supervisor restarts a dead or hung process. If it does not, run `restart`. |
| Tunnel process or connector dead | The tunnel supervisor restarts it within bounded backoff. Run `tunnel-start` if the supervisor itself is gone. |
| Quick URL stopped resolving | Read the current URL from `.runtime/public-url`; DNS can lag after a hostname change. Do not reuse the old URL. |
| Stale PIDs after a Termux restart | `down` then `up` |
| Port 3000 occupied | Find the listener; do not kill unrelated processes; change `ZEROERA_APP_PORT` if appropriate |
| Admin login unavailable | Verify `.env`, run `node scripts/setup-local-admin-auth.mjs`, restart |
| Phone rebooted | Open Termux, run `up`, then optionally re-check the URL |
| Repeated tunnel restarts | Check mobile-network stability and `.runtime/tunnel-supervisor.log`; a named tunnel with a domain is more stable than a Quick Tunnel. |

## Security notes

- The app binds loopback only; direct access from the device's mobile/LAN IP was
  verified to fail.
- Responses set `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: strict-origin-when-cross-origin`, a restrictive
  `Permissions-Policy`, a minimal `Content-Security-Policy`
  (`frame-ancestors`, `base-uri`, `object-src`), and HSTS.
- The Rust CLI is never exposed through HTTP.
- No source data, game assets, database, tokens, or secrets are uploaded.
- Quick Tunnel URLs are public to anyone who knows them. Treat them as public
  wiki addresses, not private links.
- No Cloudflare Access policy or WAF rule is available without an account.
- Login throttling exists in the app, but there is no custom edge rate limit on
  the Quick Tunnel.
- The admin password file is a one-time bootstrap secret. Move the password to a
  password manager and remove the file.
- Do not put tunnel tokens, cookies, or `.env` values in shell history, logs, or
  frontend JavaScript.
- A provider-generated hostname is not a long-term production identity. Use a
  named tunnel and custom domain when the external account setup is complete.
