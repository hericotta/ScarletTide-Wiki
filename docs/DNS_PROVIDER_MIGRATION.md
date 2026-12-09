# DNS Provider Migration

Provider-independent records live in a small JSON schema (validated by `scripts/dns-adapter.mjs`):

```json
{ "zone": "wiki.example.eu.org",
  "records": [ { "name": "@", "type": "CNAME", "content": "<tunnel-id>.cfargotunnel.com", "proxied": true } ] }
```

The domain **registry** (EU.org delegation) and the DNS **provider** (Cloudflare zone) are separate components: EU.org only stores NS pointers; all records live in the exportable zone file above.

## Procedure (manual steps marked OWNER)

1. **OWNER — EU.org registration:** create Handle at nic.eu.org; choose a ≥4-character name (direct `eu.org` or an open subdomain such as `NET.eu.org`); obtain Cloudflare nameservers first (step 2), then submit the EU.org request with them; wait for validation email. *Do not submit before nameservers answer for the zone.*
2. **OWNER — Cloudflare zone:** add the domain as a site (free plan). Cloudflare assigns two nameservers. Add the zone even before EU.org approval completes.
3. **Records (dry-run first):** write records JSON (apex CNAME → tunnel hostname, proxied). Validate + plan:
   - `node scripts/dns-adapter.mjs validate records.json`
   - `node scripts/dns-adapter.mjs plan records.json` (prints API payloads, sends nothing)
4. **Backup/export (before every change):** `CLOUDFLARE_API_TOKEN_FILE=… CLOUDFLARE_ZONE_ID=… node scripts/dns-adapter.mjs export > backup-$(date +%F).json`
5. **Apply (guarded):** `DOMAIN_DNS_MUTATION_CONFIRM=1 node scripts/dns-adapter.mjs apply records.json --apply` — upserts by name+type+content. Token file stays outside the repo; token should be zone-scoped (Zone.DNS Edit + Zone.Zone Read only).
6. **Delegate:** ensure EU.org request carries exactly the two Cloudflare nameservers; wait for approval + propagation.
7. **Verify:** `node scripts/check-dns-health.mjs` (resolution + TLS), `node scripts/check-tunnel-health.mjs` (origin/public/assets).
8. **Cut over app env:** set `PUBLIC_BASE_URL`, `TUNNEL_PROVIDER=cloudflare`, `DNS_PROVIDER=cloudflare` in the *runtime* environment of the supervisors (not in git); restart supervisors via their normal mechanism.
9. **Rollback:** restore previous records from the step-4 backup (re-apply), unset `PUBLIC_BASE_URL` (legacy zrok fallback resumes), restart supervisors. DNS TTL for proxied records is automatic (Cloudflare proxy) — rollback is record-level, no propagation wait beyond edge refresh.

## Rules

- Never commit API tokens or zone exports containing secrets (exports contain only public records; still keep them as ops artifacts).
- Never point the production hostname at an untested tunnel: test with a staging hostname first (`TUNNEL_PROVIDER` staging record, step 7 checks), per runbook.
- Avoid automated DNS failover until both providers have independently passed external tests.
