# Domain Deployment Runbook

Owner-operated steps are marked **OWNER**. Everything else can be scripted/dry-run. No step requires application source changes.

## 0. Preconditions

- [ ] Repo checks green: `npm run check`, `npm test`, `node scripts/check-domain-portability.mjs`
- [ ] Current production healthy locally: `node scripts/check-tunnel-health.mjs` (origin 200)
- [ ] Backups: export current DNS/tunnel state (step 4 of migration doc) before any change

## 1. Domain (OWNER)

1. Create Cloudflare account; add the prospective domain as a site (free plan) → note the two assigned nameservers.
2. Create EU.org Handle; submit domain request with the Cloudflare nameservers (≥4-char name; direct `eu.org` or an open subdomain).
3. Wait for EU.org validation email. **Do not announce a hostname until approved.**

## 2. DNS (OWNER credentials, scripted apply)

4. Write records JSON (apex CNAME → `<tunnel-id>.cfargotunnel.com`, proxied) — tunnel must exist first (step 3) or use a staging hostname.
5. `node scripts/dns-adapter.mjs validate records.json` → `plan records.json` (review payloads).
6. Export backup: `node scripts/dns-adapter.mjs export > dns-backup-pre-domain.json` (token via `CLOUDFLARE_API_TOKEN_FILE`, outside repo).
7. Apply: `DOMAIN_DNS_MUTATION_CONFIRM=1 node scripts/dns-adapter.mjs apply records.json --apply`.

## 3. Tunnel (OWNER credentials, staged first)

8. Create tunnel in Cloudflare Zero Trust; save token to the credentials file outside the repo (`TUNNEL_CREDENTIALS_FILE`).
9. Stage on a **test hostname** first: `TUNNEL_PROVIDER=cloudflare node scripts/tunnel-adapter.mjs diagnostics`, then guarded `start --apply` with `DOMAIN_TUNNEL_MUTATION_CONFIRM=1`.
10. `node scripts/check-dns-health.mjs` (with staging PUBLIC_BASE_URL) — resolution + TLS must pass.
11. `node scripts/check-tunnel-health.mjs` — origin/public/CSS must classify `ok` repeatedly (≥3 runs, ≥10 min apart).

## 4. External verification (OWNER — required)

12. From a device **off** the server network (phone on mobile data): load the staging hostname; confirm styled rendering (CSS applied), no console 502 storm, assets load.
13. Only after step 12 passes: repeat steps 2–11 for the production hostname. Do not disrupt the current production hostname during staging tests.

## 5. Cutover

14. Set runtime env (supervisor environment, not git): `PUBLIC_BASE_URL=https://<hostname>`, `TUNNEL_PROVIDER=cloudflare`, `DNS_PROVIDER=cloudflare`, `TUNNEL_ORIGIN_URL=http://127.0.0.1:3001`.
15. Restart supervisors via their normal mechanism; confirm `check-tunnel-health` = ok and local app unchanged.
16. External test again (step 12) on the production hostname, Wi-Fi + mobile.

## 6. Rollback

1. Restore DNS from the step-6 backup (`apply` the backup JSON).
2. Unset `PUBLIC_BASE_URL` + `TUNNEL_PROVIDER` in runtime env (legacy zrok fallback resumes automatically).
3. Restart supervisors; verify with both check scripts + external load test.

## 7. Acceptance evidence to collect

DNS export file · `check-dns-health` output (TLS authorized, SAN includes hostname) · `check-tunnel-health` ok ×3 · external screenshots (styled page, desktop+mobile) · confirmation that no recurring paid service was introduced and no secrets entered the repo.
