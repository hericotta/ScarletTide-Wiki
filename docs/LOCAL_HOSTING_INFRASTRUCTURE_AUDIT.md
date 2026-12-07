# Local hosting infrastructure audit

Date: 2026-12-07  
Device: Android 13, aarch64, Termux

## Runtime

| Item | Finding |
| --- | --- |
| OS / kernel | Android 13, Linux 5.15.194-android13 aarch64 |
| Termux prefix | `/data/data/com.termux/files/usr` |
| Node.js | v24.23.0 |
| npm | 12.2.3 |
| Rust | 1.100.1 |
| Cargo | 1.100.1 |
| cloudflared | 2026.12.0 (android/arm64) |
| Tailscale | not installed |
| Caddy | available in the Termux package repository, not installed |

## Application

| Item | Finding |
| --- | --- |
| Framework | SvelteKit `^3.5.0`, Svelte `^5.60.2`, Vite `^8.4.1` |
| Development command | `vite dev`, bound to `127.0.0.1:5173` in `vite.config.ts` |
| Production command | `node build` using `@sveltejs/adapter-node` |
| Production build | `npm run build`; `build/` exists |
| Netlify build | `npm run build:netlify`; Cloud deploy path remains separate |
| Internal port | `3000` chosen for local hosting; it was free |
| Existing listeners | none at audit time |
| Rust engine | `tools/zeroera` CLI; no HTTP port and no public exposure |
| TypeScript/Rust bridge | `src/lib/server/rust-operations.js`; not wired into a route |
| Data | local `data/` (~34 MB), `static/` (~125 MB); no SQLite database file |
| Source data | `data/source` and `data/secondary`; local and immutable |

## Network

- The device was using Android mobile-data interfaces (`rmnet_data*`), not Wi-Fi.
- Outbound HTTPS worked, including Cloudflare, GitHub, and the public reference site.
- There is no inbound public IP or router port-forwarding assumption.
- `cloudflared` can make an outbound QUIC/HTTP2 connection and registered a tunnel connection successfully.
- Android may suspend Termux when the screen is off or under battery pressure. `termux-wake-lock` is available and is used by the hosting script while a local process is running.

## Authentication and admin surface

| Item | Finding |
| --- | --- |
| Password storage | scrypt verifier (`scrypt$N$r$p$salt$hash`) |
| Session | HMAC-SHA256 signed, HttpOnly, SameSite=Strict, 8-hour TTL |
| Secret requirement | at least 32 bytes |
| Protected routes | `/admin`, `/admin/login` session flow |
| Protected actions | admin JSON/ZIP dry-run inspection |
| Public read-only API | `/api/raw/[table]`, locale endpoint, public wiki pages |
| Initial `.env` state | both auth values were empty; `/admin` was not protected |
| Current local state | `.env` is mode 600 and contains a generated scrypt hash and 32-byte secret; the one-time plaintext password is in `.runtime/admin-password.txt` (mode 600, gitignored) |

The empty-auth state was a blocker and was corrected before starting the tunnel.
If either auth value is removed, the admin dry-run actions become available
without a session. The hosting script therefore refuses to start without valid
admin auth.

## Domain and DNS

- No Cloudflare account, API token, certificate, tunnel credential, or DNS
  configuration exists on this device.
- No custom domain is configured.
- A provider-generated `*.trycloudflare.com` hostname is available through a
  Cloudflare Quick Tunnel without an account.
- A stable hostname requires a Cloudflare account, a domain, DNS control, and a
  named tunnel. Those are external account actions and were not performed.

## Decision

**Selected now: Cloudflare Quick Tunnel.**

- `cloudflared` is already installed and is the only tunnel client present.
- It requires no inbound port forwarding.
- It provides HTTPS at the Cloudflare edge.
- The SvelteKit server binds only to `127.0.0.1:3000`.
- The tunnel is outbound-only and can reconnect without a public IP.
- It works without a domain or paid service.

**Not selected now: Tailscale.**

- Tailscale Serve is private access between authenticated devices, not public
  Internet access.
- Tailscale Funnel is public but requires an account/login, and Tailscale is
  not installed.
- Installing it alongside Cloudflare Tunnel would be a competing tunnel system
  without a current need.

**Not selected: Caddy reverse proxy.**

- Cloudflare terminates HTTPS at its edge and forwards to the loopback origin.
- A second local TLS proxy would add certificates and configuration without a
  current requirement.
- Caddy remains an option if a stable local hostname or additional local
  security headers are needed later.

## Honest limitations

- Quick Tunnel URLs change whenever the tunnel restarts.
- Quick Tunnels have no uptime guarantee and are subject to Cloudflare's terms
  and rate limits.
- The phone is the server: sleep, battery optimization, network changes, or
  process termination can make the site unavailable.
- Android does not provide a 24/7 server guarantee.
- No edge WAF, Access policy, or custom rate limit is configured without a
  Cloudflare account.
- The same public wiki routes are exposed as on localhost, including the
  read-only raw-table API. Admin dry-run actions remain authentication-gated.
- No data, assets, or database are uploaded; the tunnel only forwards HTTP to
  the local process.
