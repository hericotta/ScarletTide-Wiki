# Asset discovery, R2 manifest and runtime loader

Date: 2026-12-08
Branch: `dev/zeroera-hosting`

## Approved discovery scope

Only these directories are allowlisted:

- `static` in the project worktree.
- `/storage/emulated/0/ MyDocuments/Zeroera Asset`.

The whole Android filesystem was not scanned. Symlinks are not followed.
Dependency caches, build outputs, `.runtime`, Git data, logs, backups and
credential files are excluded. Supported image extensions are PNG, JPEG, WebP,
GIF, SVG, BMP and TIFF.

## Inventory results

```text
Discovered image files:       67
Unique contents by SHA-256:    65
Duplicate files:               2
Eligible unique assets:       35
Total bytes discovered:      354,059,271
Unique bytes:                335,515,851
Eligible bytes:              283,735,743
Confidence:                  high 36, medium 24, low 5
```

Categories:

| Category | Unique assets | Eligible |
| --- | ---: | ---: |
| `characters/splash` | 36 | 20 |
| `tidemark/splash` | 23 | 15 |
| `misc/branding` | 1 | 0 |
| `misc/quarantine` | 5 | 0 |

The two duplicate files are byte-identical Severin idle copies. The five
quarantined files are reserve/preview renders without a playable Hero mapping.

Project copies that differ from the approved source asset with the same
filename are marked **medium confidence and not upload-eligible** until
reviewed. This prevents older or incomplete worktree copies from being uploaded
as if they were originals.

Outputs:

- `data/assets/asset-inventory.json`
- `data/assets/asset-inventory-report.md`
- `data/assets/asset-categories.json`
- `data/assets/source-allowlist.json`

## Manifest

Generated at:

```text
static/data/assets/asset-manifest.json
```

Current statistics:

```text
schema_version:   1
storage_provider: cloudflare-r2
bucket:           zeroera-assets
base_url:         https://pub-c8b63c2a5d9646dbafb27caeb7e4dccc.r2.dev
total assets:     65
verified assets:  0
```

Every entry has a stable content-derived asset ID, object key, public URL,
original filename, SHA-256, MIME type, dimensions, entity/category metadata and
upload status. The manifest contains metadata only, not binaries or credentials.

## Runtime loader

`src/lib/assets.ts` imports the local manifest, validates its schema/version and
HTTPS base URL, builds entity/filename/object-key indexes, and exposes:

- `assetUrl(category, entityId)`
- `assetForEntity()` / `assetForFilename()`
- `resolveAssetUrl()` with `r2`, `local`, or `placeholder` result sources
- `placeholderUrl(category)`
- `imageAttributes()` for lazy/async image loading and dimensions

Only manifest entries marked `verified` are used as R2 URLs. Because no upload
has been verified, the resolver currently falls back to existing local media or
the local placeholder. R2 being unavailable cannot block page rendering.

`SplashArt` and `EntityCard` now use the resolver while preserving their local
fallbacks and error handling.

## Placeholder system

Nine local SVG placeholders were generated under `static/placeholders/`:

```text
character, tidemark, skill, resonance, weapon,
artifact, equipment, enemy, item
```

They are 96×96 square, dark industrial surfaces with category-specific symbols
and accents. They are served locally and do not depend on R2.

## R2 synchronization engine

Commands added:

```sh
npm run assets:scan
npm run assets:classify
npm run assets:manifest
npm run assets:placeholders
npm run assets:upload -- --dry-run
npm run assets:verify
npm run assets:sync:dry
```

`assets:upload` and `assets:sync` perform real uploads only when the required
environment variables are present.

Required for real upload:

```text
R2_ENDPOINT
R2_ACCESS_KEY_ID
R2_SECRET_ACCESS_KEY
```

Optional:

```text
R2_BUCKET=zeroera-assets
R2_PUBLIC_BASE_URL=https://pub-c8b63c2a5d9646dbafb27caeb7e4dccc.r2.dev
```

`R2_ENDPOINT` is the S3-compatible endpoint (normally
`https://<account-id>.r2.cloudflarestorage.com`). It was not supplied in the task.
No credential was requested or read.

The engine:

- signs S3 requests in-process with SigV4, so secrets never enter argv or a
  temporary credentials file;
- retries transient HTTP/network failures with exponential backoff;
- persists per-object state in `.runtime/r2-upload-state.json` for resume;
- skips already verified checksums;
- verifies uploaded object metadata and the public download checksum;
- supports dry-run.

Dry-run result:

```text
total 65, eligible 35, wouldUpload 35, uploaded 0
```

Real upload without credentials stops with exit code 2 and lists only the
missing variable names.

## Tests

```text
node --test tests/asset-pipeline.test.mjs tests/entity-display.test.mjs
  7 passed, 0 failed

svelte-check
  0 errors, 0 warnings

npm run build
  PASS

production route smoke
  home, characters, character detail, tide-scars, tide-scar detail,
  items (both tabs), skills, skill detail, equipment, enemies, database,
  admin redirect, admin login, placeholder SVG, manifest JSON: expected status
```

## Not done

- No object was uploaded to R2.
- No checksum of an uploaded object was verified against R2.
- No binary asset was removed from Git.
- No manifest entry is marked `verified`.
- The SigV4 helper has structural/unit coverage but has not authenticated against
  the live R2 API.
- The R2 public endpoint is treated as a development endpoint, not a permanent
  production CDN.
- Playwright is not installed; mobile viewport screenshots were not captured.

Tracked image assets still in Git: **25 files, 44,947,326 bytes**.
