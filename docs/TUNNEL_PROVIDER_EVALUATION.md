# Free tunnel provider evaluation for a `sisyphus` URL

Date: 2026-12-07  
Target format: `https://sisyphus.<tunnel-provider-domain>`  
Device: Android Termux, aarch64

## Decision

**No genuinely free provider was verified to offer the exact `sisyphus`
subdomain reliably on this device.**

The existing Cloudflare Quick Tunnel remains the primary public URL. It is
free, HTTPS, works on Termux aarch64, and has no account requirement, but its
hostname is random and changes on tunnel restart.

One provider, Localtunnel, assigned `https://sisyphus.loca.lt` once and it was
externally reachable. After restarting the client it assigned random names
instead (`fuzzy-donkey-85.loca.lt` and `cold-grasshopper-15.loca.lt`). The
`sisyphus` name is therefore best-effort, not stable or reserved.

## Providers evaluated

| Provider | Android/Termux support | Exact `sisyphus` subdomain | HTTPS | Free limits | Verdict |
| --- | --- | --- | --- | --- | --- |
| Cloudflare Quick Tunnel | yes; cloudflared installed | no; random `*.trycloudflare.com` | yes | no account; no uptime guarantee | Current primary |
| Tunnelto | CLI is a single binary; not verified on Termux | no; custom subdomains are Pro ($4/user/month) | yes | free 10-minute trial, random subdomain | Reject |
| Serveo | yes; SSH client already installed | unverified; exact request requires registering an SSH key via Google/GitHub sign-in | yes | 3 tunnels; custom subdomains advertised; interstitial warning | Cannot complete without external account action |
| Localtunnel | CLI crashes on Android (`openurl` rejects `process.platform === "android"`); the Node API works | once assigned, then lost after restart | yes | shared, unmaintained server; no SLA or documented bandwidth guarantee | Reject as primary |
| localhost.run | yes via SSH | no; custom domains are paid | yes | random free domains | Reject |
| Pinggy | SSH-based; not tested here | no; persistent URLs are Pro | yes | 60-minute sessions, random subdomains | Reject |
| LocalXpose | not tested here | no; persistent/custom subdomains are paid | yes | 2 active tunnels, no time limit | Reject |

## Notes

- No domain was purchased and no paid service was subscribed.
- No external account was created or modified.
- The Serveo custom-subdomain path needs the user to sign in and register a
  generated SSH public key. The local evaluation key is under
  `.runtime/` and is not committed.
- Localtunnel's CLI is unusable on Android, but importing its Node API worked.
  This was tested from an ignored `.runtime` directory, not added to the project
  dependencies.
- Localtunnel's `sisyphus` assignment was externally reachable while active:
  an external fetch returned the ZeroERA Wiki HTML.
- All tunnel tests forwarded only the local HTTP app. No data or assets were
  uploaded.
- The Cloudflare tunnel stayed running during every test. It was not disrupted.

## If the user wants to pursue Serveo

The user would need to:

1. Sign in at `console.serveo.net` with Google or GitHub.
2. Register the generated SSH public key.
3. Retry `ssh -R sisyphus:80:localhost:3000 serveo.net`.
4. Verify whether `sisyphus.serveo.net` is available; it cannot be known before
   registration.
5. Accept that the free plan inserts an interstitial warning.

That requires an external account action and was not performed automatically.

## Current public URL

Read the runtime value; it changes after a Cloudflare tunnel restart:

```sh
scripts/zeroera-local-hosting.sh url
```
