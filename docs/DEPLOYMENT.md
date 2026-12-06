# Deployment guide

This project uses `@sveltejs/adapter-node`. It needs a Node.js process; it is not
a static-only site. The data read model is generated JSON, so no database is
required for the current read-only wiki.

## What "real time" means here

- **Live website:** yes. Each request is server-rendered from the current
  normalized data, so visitors always see the deployed version.
- **Instant content editing:** not implemented. `/admin` is read-only; there is
  no database, write API, CMS editor, or WebSocket/SSE feed. Updating content
  currently means rebuilding the data and redeploying the Node process.
- **Multi-user real-time CMS:** would require a persistent database, write
  endpoints, authorization, audit log, rollback, and a live-update channel. That
  is a separate backend phase, not a hosting setting.

## Runtime requirements

| Variable | Required | Purpose |
|---|---|---|
| `ORIGIN` | Production: yes | Public URL, e.g. `https://wiki.example.com`. Keeps SvelteKit CSRF/origin checks correct. |
| `BODY_SIZE_LIMIT` | For JSON/ZIP dry-runs | `8M` covers the admin dry-run limits. adapter-node defaults to 512K. |
| `PORT` | Usually platform-provided | Node listen port. |
| `HOST` | Usually `0.0.0.0` | Listen address inside a container/VPS. |
| `ADMIN_PASSWORD_HASH` | Recommended in public | Enables admin authentication. See `docs/ADMIN_AUTH.md`. |
| `ADMIN_SESSION_SECRET` | Recommended in public | At least 32 random bytes; signs admin sessions. |
| `ADDRESS_HEADER` | Behind a proxy | Set to `X-Forwarded-For` so login throttling sees the real client IP. |
| `XFF_DEPTH` | Behind one proxy | Set to `1` when using `ADDRESS_HEADER`. |
| `DATA_DIR` | Optional | Alternative path to the normalized JSON directory. |

Do not commit real `.env` values.

## Option A — Render / Railway / Fly.io (easiest)

Use a Node or Docker service, not a static site.

### Beginner path: GitHub + Render

A ZIP cannot be deployed directly to Render. Put the project in GitHub first.

1. Create a GitHub account and an **empty** repository named
   `ScarletTide-Wiki` (no README, no `.gitignore`).
2. In Termux, from the project folder:
   ```bash
   cd ~/ScarletTide-Wiki
   git remote add origin https://github.com/<your-username>/ScarletTide-Wiki.git
   git push -u origin main
   ```
   GitHub does not accept your account password for Git. Create a
   **Personal Access Token** (classic, `repo` scope) and paste it when Git asks
   for a password. Keep the token private.
3. Sign in to Render with GitHub, choose **New → Web Service**, and connect the
   repository.
4. Use:
   - Runtime: **Node**
   - Build command: `npm ci && npm run data:build && npm run build`
   - Start command: `node build`
   - Plan: **Free**
5. Add environment variables:
   ```env
   NODE_VERSION=24
   BODY_SIZE_LIMIT=8M
   ORIGIN=https://<your-service>.onrender.com
   ADMIN_PASSWORD_HASH=<generated hash>
   ADMIN_SESSION_SECRET=<random secret>
   ```
   `ORIGIN` must exactly match the public Render URL, with `https://` and no
   trailing slash. If forms return a cross-site POST error, this value is wrong.
6. Deploy and open the `*.onrender.com` URL.

Render's free web service sleeps after inactivity, so the first visit after a
pause can take several seconds. Paid plans stay warm. A custom domain is
optional; the free `onrender.com` subdomain is enough.

Generate admin values locally:

```bash
ADMIN_PASSWORD='your long password' npm run admin:hash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

The second command prints `ADMIN_SESSION_SECRET`.

### General platform steps

1. Push the project to a Git repository.
2. Create a **Web Service** (Render/Railway) or an app (Fly.io).
3. Build command:
   ```bash
   npm ci && npm run data:build && npm run build
   ```
4. Start command:
   ```bash
   node build
   ```
5. Set the environment variables from the table above.
6. Add your domain in the platform dashboard, then create the DNS record it
   asks for.
7. HTTPS is handled by the platform.

Notes:

- Free tiers often sleep when idle. Use a paid/always-on instance if the site
  must respond immediately at all times.
- `npm run data:build` is required when deploying from Git because
  `data/normalized/` is ignored. `data/source/` and `data/secondary/` are
  committed inputs.
- Vercel/Netlify are not drop-in targets for `adapter-node`; switching to them
  requires changing the adapter and deployment model.

## Option B — VPS + Docker + Caddy (full control)

Recommended when you want your own domain, HTTPS, and no platform sleep.

### Dockerfile

```dockerfile
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run data:build && npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/build ./build
COPY --from=build /app/data/normalized ./data/normalized
COPY --from=build /app/data/source/game-tables ./data/source/game-tables
USER node
EXPOSE 3000
CMD ["node", "build"]
```

The source game tables are copied because `/api/raw/[table]` reads them at
runtime. `data/reference/`, `data/secondary/`, tests, and docs are not needed in
the runtime image.

### docker-compose.yml

```yaml
services:
  app:
    build: .
    restart: unless-stopped
    environment:
      ORIGIN: https://wiki.example.com
      BODY_SIZE_LIMIT: 8M
      PORT: 3000
      HOST: 0.0.0.0
      ADDRESS_HEADER: X-Forwarded-For
      XFF_DEPTH: 1
      ADMIN_PASSWORD_HASH: ${ADMIN_PASSWORD_HASH}
      ADMIN_SESSION_SECRET: ${ADMIN_SESSION_SECRET}
    expose:
      - "3000"

  caddy:
    image: caddy:2
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
      - "443:443/udp"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config

volumes:
  caddy_data:
  caddy_config:
```

### Caddyfile

```caddyfile
wiki.example.com {
  encode zstd gzip
  reverse_proxy app:3000
}
```

Caddy obtains and renews HTTPS certificates automatically after the domain's
DNS `A`/`AAAA` record points to the server.

Run:

```bash
docker compose up -d --build
```

Update after changing data or code:

```bash
docker compose up -d --build
```

## Option C — Manual Node process (VPS without Docker)

```bash
npm ci
npm run data:build
npm run data:validate
npm run build
```

Run under a process manager (systemd, pm2) with:

```bash
ORIGIN=https://wiki.example.com \
BODY_SIZE_LIMIT=8M \
PORT=3000 HOST=127.0.0.1 \
ADDRESS_HEADER=X-Forwarded-For XFF_DEPTH=1 \
ADMIN_PASSWORD_HASH="$ADMIN_PASSWORD_HASH" \
ADMIN_SESSION_SECRET="$ADMIN_SESSION_SECRET" \
node build
```

Put Nginx/Caddy in front for HTTPS. If the proxy is on the same host, binding
Node to `127.0.0.1` is safer.

## Updating content

```bash
# after changing data/source or translation inputs
npm run data:build
npm run data:validate
npm test
npm run build
# restart/redeploy the Node service
```

For Docker: `docker compose up -d --build`.

If you later add a CMS with write access, add a database, backups, migrations,
and a rollback procedure before enabling writes.

## Security checklist

- Set admin authentication before exposing `/admin`.
- Use HTTPS only.
- Keep `.env` out of Git; back it up securely.
- Set `ORIGIN` to the exact public origin.
- Set `ADDRESS_HEADER`/`XFF_DEPTH` correctly when behind a proxy.
- Keep `BODY_SIZE_LIMIT` at the smallest value that supports intended uploads.
- Run `npm audit` and update dependencies.
- Do not enable admin write features without a database, authorization, audit
  log, and rollback.

## Backups

- Keep the source archive and Git history.
- Back up `.env` secrets separately.
- Back up Caddy's certificate volume only if you want faster recovery; it can
  reissue certificates.
- No content database exists yet, so there is no database backup to schedule.

## Cost sketch

- Render/Railway/Fly.io: free tier with sleep, or roughly a few dollars/month
  for always-on.
- Small VPS: roughly a few dollars/month.
- Domain: yearly fee.
- Caddy/HTTPS: free.
