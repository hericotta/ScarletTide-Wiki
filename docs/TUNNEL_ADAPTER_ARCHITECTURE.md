# Tunnel Adapter Architecture

Implementation: `scripts/tunnel-adapter.mjs` (+ shared config in `scripts/domain-config.mjs`).

## Interface

Every provider implements the same verbs:

`start` · `stop` · `status` · `health` · `reconnect` · `rollback` · `hostname` · `diagnostics`

- Read-only verbs (`status`, `health`, `hostname`, `diagnostics`) always run.
- Mutating verbs (`start`, `stop`, `reconnect`, `rollback`) are **plans only** unless invoked with `--apply` **and** `DOMAIN_TUNNEL_MUTATION_CONFIRM=1`. Plans never contain credential values (file paths only); diagnostics output is secret-redacted.
- `getPublicHostname` semantics: the configured `PUBLIC_BASE_URL` hostname — identical across providers by design (DNS moves, name doesn't).

## Providers

### zrok (current production, legacy)

- Delegates lifecycle to the existing supervisors (`zrok-public-supervisor.sh` + unified supervisor); the adapter never spawns a second tunnel and never duplicates supervision logic.
- `status` inspects the existing pid files and probes the public URL.
- Known limitation (measured 2026-12-09): OpenZiti circuit latency/instability from this device causes intermittent edge 502s — see the public-access investigation archived with UX-021.
- Custom-domain support: a reserved share hostname is provider-branded (`sisyphus.share.zrok.io`); treat as fallback only.

### Cloudflare Tunnel (target adapter)

- Binary: `cloudflared` (verified present on the production device: version 2026.12.0). Path overridable via `CLOUDFLARE_TUNNEL_BINARY`.
- Credentials: tunnel token file referenced by `TUNNEL_CREDENTIALS_FILE` (outside repo). Without it, `start` correctly reports BLOCKED.
- Public hostname: a proxied CNAME in the Cloudflare zone pointing at `<tunnel-id>.cfargotunnel.com`, managed via `scripts/dns-adapter.mjs`. TLS terminates at the Cloudflare edge (see TLS doc); the origin stays loopback HTTP.
- Readiness gate: **not production-ready until** (a) a real tunnel exists under owner credentials, (b) the custom hostname resolves + TLS validates, and (c) external-device HTTPS/asset tests pass. Until then it is a staged adapter, exercised only via dry-run plans.

### Adding a provider

1. Implement the verb set behind the same dispatcher contract (plans + guarded mutation).
2. Prove custom-hostname + HTTPS behaviour on a staging hostname.
3. Only then allow it as `TUNNEL_PROVIDER` in production env.

## Rollback semantics

`rollback` stops the candidate provider's process (adapter-managed only) and restores the previous provider via its own supervisor path; DNS/env rollback per `DNS_PROVIDER_MIGRATION.md` step 9. No application source change is involved at any step.
