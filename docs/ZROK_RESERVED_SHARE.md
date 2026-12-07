# zrok Reserved Share hosting

Date: 2026-12-07  
Public hostname: `https://sisyphus.share.zrok.io`  
Local origin: `http://127.0.0.1:3000`

## Installed binary

- Termux package: `zrok 1.1.13-1` (native Android aarch64/bionic)
- CLI: `zrok`
- `zrok version`: `v1.1.x [developer build]`

The upstream GitHub release `v2.0.11` provides `zrok_2.0.11_linux_arm64.tar.gz`.
Its checksum was verified, but the binary requires the glibc interpreter
`/lib/ld-linux-aarch64.so.1`, which does not exist on Android. It was not
installed.

The Termux package supports the v1 reserved-share workflow:

```sh
zrok reserve public --unique-name sisyphus --json-output http://127.0.0.1:3000
zrok share reserved <share-token> --headless
```

## Account setup

Register at <https://myzrok.io>. In the zrok console, obtain the environment
token. Do not paste it into chat, Git, a URL, or a log.

In Termux:

```sh
read -r -s -p 'zrok token: ' ZROK_TOKEN
echo
zrok enable "$ZROK_TOKEN"
unset ZROK_TOKEN
zrok status
```

The enabled environment is stored locally under `~/.zrok`.

## Reservation

The public name `sisyphus` was accepted and reserved on
`share.zrok.io`. The reservation metadata is stored locally at:

```text
.runtime/zrok-reservation.json
```

That file is gitignored and must not be committed. The reservation must not be
released or deleted without explicit user permission. The assigned endpoint is
`https://sisyphus.share.zrok.io`.

## Hosting commands

The zrok share is managed by `scripts/zeroera-zrok-tunnel.sh`:

```sh
scripts/zeroera-zrok-tunnel.sh start
scripts/zeroera-zrok-tunnel.sh status --human
scripts/zeroera-zrok-tunnel.sh health
scripts/zeroera-zrok-tunnel.sh stop
```

The main hosting wrapper manages the SvelteKit server and selects zrok as the
primary tunnel when it is available:

```sh
scripts/zeroera-local-hosting.sh up
scripts/zeroera-local-hosting.sh status --human
scripts/zeroera-local-hosting.sh url
scripts/zeroera-local-hosting.sh down
```

`up` and `recover` are idempotent. When zrok starts successfully, Cloudflare is
stopped but its configuration remains available as a manual fallback:

```sh
scripts/zeroera-local-hosting.sh tunnel-start
```

`host:status` distinguishes the SvelteKit server, the zrok tunnel, and the
Cloudflare fallback. `host:check` checks the active primary URL.

## Reverse-proxy headers

The local server binds only to `127.0.0.1:3000`. zrok and Cloudflare both provide
the public HTTPS edge and forward to that origin.

adapter-node is configured with:

```text
PROTOCOL_HEADER=x-forwarded-proto
HOST_HEADER=host
ADDRESS_HEADER=X-Forwarded-For
XFF_DEPTH=1
```

`X-Forwarded-For` is used so login throttling sees a client address through
both tunnel providers. No internal port is opened on the LAN.

## Verification performed

- HTTPS certificate: valid wildcard certificate for `*.share.zrok.io`, issued
  by Amazon RSA 2048 M04, valid through 2027-02-26.
- Homepage, characters, items, enemies, story, database, search, and admin
  login: HTTP 200.
- Animated WebP asset: served as `image/webp` with the expected byte size.
- Admin login: Secure, HttpOnly session cookie established; authenticated admin
  page rendered.
- Unauthenticated admin action: HTTP 401.
- Security headers: nosniff, frame denial, referrer policy, permissions policy,
  minimal CSP, and HSTS present.
- External fetch from a different network path returned the ZeroERA page.
- Stopping and restarting the zrok share kept the same public hostname.
- Killing the zrok process caused its supervisor to restart it; the URL stayed
  the same and the site recovered.
- A full `down`/`up` cycle kept the public hostname and passed the public access
  checker.
- Cloudflare fallback was separately checked before being stopped.

## Interstitial

No interstitial was observed during external checks. zrok's pricing page says
an anti-phishing interstitial can be shown for public shares from unverified
free accounts; that page may appear for some visitors until the account is
verified. No payment information was added.

## Free-tier limits

The published free plan lists 5 GB per day, 25 environments, 50 share backends,
and 50 private access frontends. A prior zrok staff answer mentioned a
2-reserved-share limit for free accounts. The account's actual limit should be
checked in the zrok console.

## Remaining limitations

- zrok's public service is shared infrastructure with no guarantee of 24/7
  availability.
- Android can still suspend or kill Termux; the user may set Termux battery
  usage to Unrestricted manually.
- `zrok` 1.1.13 is older than upstream 2.0.11 because the upstream Linux binary
  is glibc-only.
- The Cloudflare fallback uses a changing Quick Tunnel hostname.
- No token, password, private key, or `.runtime` contents are committed.
