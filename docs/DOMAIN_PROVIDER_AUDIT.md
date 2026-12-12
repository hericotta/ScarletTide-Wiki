# Domain Provider Audit

Date: 2026-12-10 · Scope: $0 recurring cost, free **custom subdomain**, nameserver delegation required (so DNS can live at Cloudflare with the tunnel hostname managed there). No domain was registered by the agent; availability was not inferred.

## EU.org — PREFERRED

- **What it is:** free subdomain registrations since 1996, volunteer-run (nic.eu.org), aimed at individuals and non-profits who cannot afford NIC fees.
- **Eligibility:** individuals / non-profit or small sites; direct `eu.org` registrations carry anti-proliferation constraints (subdomains ≥4 chars are the normal auto-eligible path; 2–3 char names restricted). Registering under an open subdomain (e.g. `NET.eu.org`, `INT.eu.org`) is advised over creating flat namespace directly under `eu.org`, but a ≥4-character direct name is permitted.
- **Procedure:** create a Handle (account) at nic.eu.org → configure nameservers first → submit domain request → **human validation by email** ("a few days" officially; community reports vary widely, weeks to months possible).
- **Nameserver delegation:** **NS only, by design.** EU.org provides no A/CNAME records of its own — you delegate the zone to your nameservers. This is exactly what Cloudflare DNS needs.
- **CNAME support:** provided by the delegated DNS provider (Cloudflare), not by EU.org.
- **DNS API:** none at EU.org (delegation only) — all record management happens at the chosen DNS provider (Cloudflare API in our design).
- **Cloudflare path (verified from multiple current guides):** add the prospective domain as a site in Cloudflare to obtain its two assigned nameservers → paste them into the EU.org request → after approval the zone is live at Cloudflare. (Older guides used an interim free-DNS provider to bootstrap NS; direct Cloudflare NS submission is documented to work.)
- **Transfer/revocation:** domains can be transferred between EU.org Handles; the service may refuse/revoke for policy violations (spam, phishing, malware, standards/trademark abuse per EU.org general policy).
- **Reliability:** operating since 1996; single volunteer organisation — longevity is proven, approval latency is the main cost. No fees, no ads.

**Verdict:** satisfies "NS delegation + $0 + stable custom hostname". Preferred, pending human registration/approval (manual, owner-operated).

## is-a.dev — REJECTED for this architecture

- Free subdomains (`name.is-a.dev`) for individuals with GitHub accounts; registration is a JSON file + PR to `is-a-dev/register`, maintainer-reviewed. Software-development-related non-commercial projects only; root subdomains are for portfolios/dev projects.
- Records: A, AAAA, CAA, CNAME, MX, TXT, SRV, TLSA, URL-redirect; **NS records are restricted**: explicitly not granted for DNS providers such as Cloudflare/deSEC, not for convenience or self-hosting ease, and denied for accounts <30 days old; owner case-by-case review.
- Because NS delegation to Cloudflare is effectively unavailable, a Cloudflare Tunnel public hostname (which must be a record in a Cloudflare zone you control) cannot be hosted that way. A plain CNAME to the current zrok hostname would keep a branded dependency — interim only, not the target architecture. ToS also prohibits proxy/VPN-style services and transfers/monetisation.
- **Verdict:** unsuitable as the primary domain for a portable Cloudflare-Tunnel architecture.

## DuckDNS — REJECTED

- Free dynamic DNS (`name.duckdns.org`): A/AAAA/TXT updates via token API; no NS delegation, no CNAME records offered (the reverse: you CNAME your own domain *to* DuckDNS). Account/domain limits unpublished (~5 historically).
- Requires a reachable public IP; our origin sits behind a tunnel by design. Not applicable as the stable custom hostname layer.

## FreeDNS (afraid.org) — FALLBACK

- Long-running free DNS (shared-domain registry, ~22k domains). Subdomain records include A, AAAA, CNAME, MX and **NS delegation**; dynamic-update API with account token.
- NS delegation to Cloudflare nameservers is therefore possible in principle.
- Risks (per administrator's own FAQ): shared domains are contributed by third parties and **can disappear**; only admin-owned domains (e.g. mooo.com) are comparatively stable; free accounts are limited (historically 5 subdomains); domains left "broken" >365 days get disabled.
- **Verdict:** viable fallback if EU.org approval stalls; not preferred for a long-lived production hostname.

## deSEC — DNS hosting only (complement, not a domain provider)

- Free, API-driven authoritative DNS for domains you already control. Useful as generic DNS if a domain is obtained elsewhere; provides no registrable namespace. Not selected (Cloudflare DNS is the target because tunnel hostnames must live in the tunnel provider's zone).

## Others considered briefly

- **No-IP free:** requires periodic manual confirmation — poor fit for unattended stability.
- **js.org / similar GitHub-admission programs:** admission-gated aliases aimed at GitHub Pages projects; not evaluated as tunnel/DNS delegation providers.
- **Commercial registrars:** excluded by the $0 requirement.

## Recommendation

1. **EU.org** (direct or open-subdomain name, ≥4 chars) delegated to **Cloudflare DNS** (free zone + scoped API token file outside the repo).
2. **Cloudflare Tunnel** as the first tunnel adapter behind that hostname; zrok retained as legacy fallback until the custom hostname passes external HTTPS/asset tests.
3. FreeDNS (admin-owned shared domain, NS → Cloudflare) only if EU.org approval does not arrive in acceptable time.

Registration itself is a **manual, owner-operated** step (account creation + human EU.org validation). Nothing was registered during this audit.
