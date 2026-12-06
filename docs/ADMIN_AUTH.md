# Admin authentication

The admin route has a real, server-side authentication layer. It is not a mock
login screen.

## What is implemented

- Password verification with `scrypt` (`node:crypto`), stored as
  `scrypt$N$r$p$salt$hash`.
- Stateless sessions signed with HMAC-SHA256, stored in an `httpOnly`,
  `SameSite=Strict` cookie.
- Eight-hour session expiry.
- Login throttling: five failed attempts per client address per 15-minute
  window, held in process memory.
- Login and logout form actions.
- `/admin` and both dry-run actions require a valid session when
  authentication is configured.

## Configuration

Both variables are required. Authentication stays disabled if either is
missing or if the secret is shorter than 32 bytes.

```bash
export ADMIN_PASSWORD_HASH="$(ADMIN_PASSWORD='your long password' npm run admin:hash)"
export ADMIN_SESSION_SECRET="$(node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))")"
```

`ADMIN_SESSION_SECRET` must be random and kept private. Changing it invalidates
all existing sessions.

For a local production preview:

```bash
npm run build
ORIGIN=http://127.0.0.1:4173 \
BODY_SIZE_LIMIT=8M \
PORT=4173 HOST=127.0.0.1 \
ADMIN_PASSWORD_HASH="$ADMIN_PASSWORD_HASH" \
ADMIN_SESSION_SECRET="$ADMIN_SESSION_SECRET" \
node build
```

Node 24 can load a local `.env` file instead:

```bash
node --env-file=.env build
```

`.env` files are ignored by Git. `.env.example` contains placeholders only.

## Explicit limitations

- Sessions are stateless: a copied cookie remains valid until expiry. Logout
  clears the browser cookie but cannot revoke a copied token server-side.
- Login throttling is in-memory. It resets on restart and is not shared across
  multiple server processes.
- There is one admin identity. There are no roles, user accounts, audit trail,
  or persistent session store.
- The admin route still cannot write data. Import commit, staging persistence,
  change log, rollback, and CMS editing remain unimplemented.
- Do not expose this admin route publicly without HTTPS and a reviewed
  deployment configuration.
