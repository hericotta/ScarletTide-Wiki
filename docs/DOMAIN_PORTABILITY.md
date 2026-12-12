# Domain Portability Architecture

Goal: the public hostname never changes when tunnel/DNS providers change. Only DNS records and environment values move; application source does not.

## Layers

```
Users ──> https://<stable hostname>            (PUBLIC_BASE_URL)
              │  DNS (provider-managed zone, exportable)
              ▼
        Tunnel edge (Cloudflare Tunnel | zrok | …)   ← replaceable adapter
              │  http://127.0.0.1:3001 (loopback origin, always)
              ▼
        SvelteKit origin (adapter-node)  ── env: ORIGIN=<public URL>, forwarded headers trusted ×1
```

## Environment contract (`config/domain.example.env`)

| Variable | Meaning | Default today |
| --- | --- | --- |
| `PUBLIC_BASE_URL` | Stable public origin | legacy fallback `https://sisyphus.share.zrok.io` (flagged) |
| `PUBLIC_API_URL` | API origin (same-origin by default) | = PUBLIC_BASE_URL |
| `PUBLIC_ASSET_URL` | Asset origin (same-origin by default) | = PUBLIC_BASE_URL |
| `PUBLIC_STATUS_URL` | Status/health base | = PUBLIC_BASE_URL |
| `TUNNEL_PROVIDER` | `cloudflare` \| `zrok` \| `none` | unset (legacy zrok runtime) |
| `TUNNEL_ORIGIN_URL` | Loopback origin (enforced) | `http://127.0.0.1:3001` |
| `TUNNEL_CREDENTIALS_FILE` | Path to tunnel credential file (outside repo) | — |
| `DNS_PROVIDER` | `cloudflare` \| `generic` \| `none` | unset |
| `CLOUDFLARE_API_TOKEN_FILE` | Path to scoped API token file (outside repo) | — |
| `CLOUDFLARE_ZONE_ID` | Zone id of the custom domain | — |

Resolution lives in `scripts/domain-config.mjs` (`loadDomainConfig`): PUBLIC_* fall back to PUBLIC_BASE_URL; PUBLIC_BASE_URL falls back to the legacy zrok URL with an explicit warning so current production is unchanged until migration.

## Current-state audit findings (2026-12-10)

- **No hardcoded provider URLs in `src/`** (grep-verified; `scripts/check-domain-portability.mjs` now regression-guards this).
- Ops scripts (`zeroera-supervisor.sh`, `production-auto-deploy.sh`, `ops-status.mjs`) previously hardcoded the zrok URL; they now read `PUBLIC_BASE_URL` with the legacy default — behavior identical until the env is set.
- SvelteKit is configured inline in `vite.config.ts` (adapter-node; dev server loopback only). No `paths.base`, so assets are relative (`./_app/...`) and host-independent.
- **CORS:** none configured — the app is same-origin only; no cross-origin API consumers exist to re-point.
- **CSP (hooks.server.ts):** `frame-ancestors 'none'; base-uri 'self'; object-src 'none'` — no origin allowlists to update. HSTS is emitted (meaningful on HTTPS).
- **Cookies:** locale + admin session cookies are host-scoped by default; a hostname migration means users re-select locale/re-login once. No `Domain=` attribute pins the old host.
- **OAuth/WebSockets:** none present. **Canonical/OG/sitemap/robots:** none emitted (no absolute URLs anywhere) — portable by construction; adding them later must use `PUBLIC_BASE_URL`.
- `zeroera-local-hosting.sh` parses `trycloudflare.com` URLs for **ephemeral dev quick-tunnels only** — not a production path; documented, left as-is.

## Migration principle

Changing PUBLIC_BASE_URL (env) + DNS record (zone) + tunnel adapter selection moves the public entry point. No source edits. Rollback = revert env + DNS record. See `DNS_PROVIDER_MIGRATION.md` and `DOMAIN_DEPLOYMENT_RUNBOOK.md`.
