# Security report

Date: 2026-12-11
Branch: `refactor/repository-optimization`

## 1. Secrets audit

Scanned all tracked text files for GitHub/OpenAI/AWS tokens, private keys and
64-hex credentials.

- 36 pattern hits, **all confirmed false positives**: SHA-256 hashes in asset
  manifests, localization coverage and candidate manifests (e.g.
  `917b8a02...` is the TextMap hash). No credential is tracked.
- `.env` is ignored (`.gitignore: .env`, `.env.*`, with `!.env.example`).
  `.env.example` contains only empty placeholders and generation commands.
- No token was printed, committed or written to a report during this work. The
  Crowdin PAT supplied for the sync task was passed only through an environment
  variable to one command and is not stored in the repository.

## 2. Dependency audit

- `npm audit --omit=dev`: **0 vulnerabilities**.
- `npm ci`: clean install from the lockfile, 0 vulnerabilities reported.
- Every declared runtime dependency is used:
  `@fontsource/archivo-black` (`src/app.css`), `fflate`
  (`src/lib/server/import-analysis.js`, smoke test), `pinyin-pro`
  (`scripts/build-data.mjs`).
- No dependency was added or upgraded in this pass.

## 3. Application security review

| Area | Finding |
| --- | --- |
| Admin authentication | `scrypt` password verifier with `timingSafeEqual`; HMAC-SHA256 session, httpOnly cookie, 8 h expiry, minimum 32-byte secret enforced (`isAuthConfigured`). |
| Brute force | In-memory login limiter (5 attempts / 15 min). Limitation documented in code: per-instance, resets on restart. |
| Auth boundary | `hooks.server.ts` verifies the session on every request and exposes only booleans to locals. |
| Security headers | `x-content-type-options`, `x-frame-options: DENY`, referrer policy, permissions policy, CSP (`frame-ancestors 'none'; base-uri 'self'; object-src 'none'`), HSTS. |
| Path traversal | `getRawTable` rejects resolved paths outside the table directory; ZIP analysis rejects `../` members and unsafe paths (covered by smoke test). |
| XSS | Svelte escapes interpolations; no `{@html}` of user data found; ZIP/JSON dry-run renders text only. |
| CSRF | SvelteKit origin check; `ORIGIN` documented for local preview. |
| Injection | No SQL; data access is file-based JSON with validated IDs. |
| Error leakage | Server errors return generic messages; no token or stack trace in responses. |
| Logging | No secret is logged; CI workflows mask the Crowdin token and never echo it. |
| CI/CD | Workflows are `workflow_dispatch`-only for writes, restricted to `refs/heads/main`, use read/write environments, require `confirm=I_UNDERSTAND` and `CROWDIN_PRODUCTION_WRITES_ENABLED`, pin actions by SHA and disable persisted credentials. |

## 4. Repository protections (unchanged)

No access right, secret, environment policy or Crowdin permission was changed.
No production deployment was performed.

## 5. Open items

| Item | Status | Note |
| --- | --- | --- |
| Rust localization counter divergence (F-07) | Pending | Correctness, not a security issue; read-model parity passes. |
| Login limiter is per-instance | Accepted | Documented; a shared store is only needed for multi-instance deployments. |
| 9 unresolved `Stage.MonsterPreview` links | Accepted | Data completeness, shown honestly in the UI. |
| Netlify/hosting credentials | Out of scope | Not present in this environment; nothing was requested or stored. |
