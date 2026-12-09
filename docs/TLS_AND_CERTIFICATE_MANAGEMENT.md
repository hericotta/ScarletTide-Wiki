# TLS and Certificate Management

## Today (zrok)

- Edge TLS is terminated by zrok/OpenZiti. Verified live 2026-12-10 with `scripts/check-dns-health.mjs`:
  - Certificate authorized, issuer Amazon, `validTo: Feb 26 23:59:59 2027 GMT`, SANs `*.share.zrok.io`, `*.shares.zrok.io`, `*.zrok.io`.
  - This is a **provider-managed shared certificate** for the branded hostname — it cannot be reused for a custom hostname.
- Origin is plain HTTP on loopback (`127.0.0.1:3001`) with adapter-node forwarded-header trust (`PROTOCOL_HEADER=x-forwarded-proto`, `HOST_HEADER=host`, `ADDRESS_HEADER=X-Forwarded-For`, `XFF_DEPTH=1`). The app also emits HSTS (effective once served over HTTPS).

## Target (custom domain on Cloudflare)

- Cloudflare issues and renews the edge certificate for the zone automatically (Universal SSL) once the hostname is proxied to the tunnel. No certificate files to manage on the device, no ACME client needed.
- Validation steps per hostname: DNS resolves to Cloudflare edge → TLS `[authorized]` true via `check-dns-health.mjs` → SAN list contains the custom hostname → external browser shows no warning (owner/external test).
- Origin remains loopback HTTP; `ORIGIN` env = `PUBLIC_BASE_URL`; forwarded-header settings unchanged. Do **not** expose port 3000/3001 beyond loopback.
- If a future provider requires origin-side TLS (mTLS/origin certs), that is a provider-adapter change, documented then — never by exposing the dev port.

## Rules

- Never disable TLS verification, HSTS, CSP, or auth to "make it load" (hard constraint).
- Certificate problems are diagnosed with `check-dns-health.mjs` output (issuer/validity/SANs), not by weakening settings.
- Cookie note: admin session + locale cookies are host-scoped; after hostname migration users authenticate again on the new host (expected, documented in runbook).
