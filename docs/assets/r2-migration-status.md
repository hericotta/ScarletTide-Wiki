# Cloudflare R2 Asset Migration — Status

Date: 2026-12-11 · Branch: `feat/r2-asset-migration-20261211`

**Overall: PASS (SCOPED) for repository-side audit and tooling · BLOCKED for every R2 bucket operation (no credentials in this environment).**

## A. Inventory (real data, generated)

Source: `npm run assets:scan` → `data/assets/asset-inventory.{json,md}` (`scripts/assets/scan.mjs` + shared `scripts/assets/lib.mjs`).

| Metric | Committed snapshot | Fresh scan in this environment |
| --- | ---: | ---: |
| Discovered image files | 67 | 126 |
| Unique contents by SHA-256 | 65 | 102 |
| Duplicate files | 2 | 24 |
| Eligible unique assets | 35 | 41 |
| Bytes discovered | 354,059,271 | 467,819,011 |

The committed snapshot (`data/assets/asset-inventory.json`) was preserved, not overwritten: the fresh scan also sees the approved external game-source directory `/storage/.../Zeroera Asset`, which is present on this device but was not part of the snapshot environment. Scan output is therefore environment-dependent (finding, not fixed here). The eligible-count consistency with the dry run (35) holds in both.

Category breakdown of the fresh scan: characters/splash 32 (24 eligible) · tidemark/splash 23 (17) · backgrounds 9 · misc/quarantine 37 · misc/branding 1.

Local `static/` tree: 46 files, ~125 MB, dominated by 35 splash images.

Committed R2 manifest (`static/data/assets/asset-manifest.json`): 65 asset records, bucket `zeroera-assets`, base URL `https://pub-c8b63c2a5d9646dbafb27caeb7e4dccc.r2.dev` (R2 public development URL, not a custom domain), **verified_assets: 0**.

Dry-run synchronization (`node scripts/assets/r2-sync.mjs upload --dry-run`, no credentials needed):

```json
{ "mode": "dry-run", "total": 65, "eligible": 35, "skippedVerified": 0,
  "wouldUpload": 35, "uploaded": 0, "verified": 0, "failed": 0 }
```

## B. R2 connection — BLOCKED

No `R2_*` / `CLOUDFLARE_*` / `AWS_*` variables exist in the environment or in `~/ScarletTide-Wiki/.env`. The existing tooling requires exactly these (names only, values never printed):

`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`, `R2_BUCKET`, `R2_REGION`, `R2_PUBLIC_BASE_URL` (optional `R2_MAX_ATTEMPTS`).

Consequences (classified honestly):

- R2 object inventory / metadata / ETags: **UNVERIFIABLE** without credentials.
- Upload / overwrite / verify / readback: **BLOCKED** (owner authorization + credentials).
- Public endpoint TLS/MIME/cache verification: **NOT TESTED** (no network authorization to the R2 public URL was exercised in this environment).
- Bucket access policy / custom domain changes: **NOT AUTHORIZED**.

Environment check: `node scripts/assets/r2-sync.mjs verify` returned `checked: 0` because no object could be reached; it is not evidence that R2 is empty or healthy.

## C. Source-reference replacement (Phase V) — deliberately NOT DONE

`src/lib/assets.ts` already centralizes manifest access (validated manifest, `ASSET_MANIFEST_VERSION`, placeholder fallbacks), and `static/data/assets/asset-manifest.json` has **0 verified assets**. Replacing local references with R2 URLs now would mean guessing unverified object keys, which the directive forbids ("Do not replace an asset reference unless the corresponding R2 object has been verified"). Local placeholders (`static/placeholders/*.svg`) remain the correct local fallback.

## D. Automation

Existing, reconciled (not duplicated): `scripts/assets/{scan,classify,manifest,r2-sync}.mjs`, npm scripts `assets:*`, env-based credentials, `--dry-run`, retry/backoff (`R2_MAX_ATTEMPTS`) and an S3-compatible client. No new supervisor or workflow was created; the existing Termux supervisor remains the only process manager. Continuous R2 sync cannot be exercised without credentials → **BLOCKED**.

## E. Rollback / safety

- No R2 object was written or deleted; no local asset was deleted.
- Only generated inventory/report files were regenerated on this branch.
- Rollback: discard the branch; manifests and local assets are unchanged.

## F. Owner actions required

1. Provide R2 credentials through the secret-management mechanism (never in chat): the six variables above, scoped to bucket `zeroera-assets`.
2. Authorize bucket-side operations and (if desired) a custom public domain.
3. After credentials exist: run `node scripts/assets/r2-sync.mjs upload --dry-run`, then `upload`, `verify`, and only then replace source references in a follow-up branch with a rollback window.
