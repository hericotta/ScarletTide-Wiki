# Progress Log

## Phase 0 — Source audit and governance ✅

Completed:

- audited all supplied source artifacts read-only
- verified 156 game tables / 14,286 records
- confirmed 5 empty tables and 0 duplicate IDs within tables
- copied authoritative inputs byte-for-byte into `data/source/`
- recorded SHA-256 sums and source inventory
- documented TextMap, XLIFF, item-catalog, and media limitations
- confirmed there is no official English localization and no verified media mapping

Documents:

- `docs/PHASE_0_AUDIT.md`
- `docs/SOURCE_INVENTORY.md`
- `docs/SOURCE_TABLE_SCHEMA_INVENTORY.md`
- `docs/source-table-inventory.json`
- `docs/DATA_INTEGRITY_REPORT.md`

## Phase 1 — SvelteKit application and normalized read model ✅

Completed:

- SvelteKit 3.5 + Svelte 5 + TypeScript + Vite 8 + Tailwind 4 scaffold
- adapter-node configured in `vite.config.ts`
- `#lib` import aliases instead of removed `$lib`
- locale cookie handling and VI/ZH/EN UI dictionary
- responsive dark shell: collapsible sidebar, mobile drawer, topbar, search, locale switcher
- normalized read model generated from immutable source data
- provenance on normalized records
- public modules: characters, skills, equipment, items, source items, enemies, buffs, drops, recipes, stages, story, search, database browser
- raw-table JSON endpoint and raw table browser
- read-only admin dashboard with sandboxed JSON dry-run only
- error page and 404 handling
- `scripts/build-data.mjs` with source hash verification

Normalized output at that phase: 15 files, 9.60 MB.

## Phase 2 — Translation pipeline, validation, and release checks ✅

Completed:

- added hash-verified secondary translation inputs under `data/secondary/`
- implemented translation priority:
  1. direct Crowdin key
  2. secondary source matching exact Chinese text / item identity
  3. exact reuse of an existing Crowdin translation for the same Chinese text
  4. original Chinese with visible fallback when no safe translation exists
- excluded four conflicting TextMap keys rather than guessing
- added translation provenance to localized values (`viSource`, `enSource`)
- localized item catalog names/descriptions from secondary sources
- localized story title/text/line objects and updated story list/detail UI
- exposed translation provenance in `LocalizedText`, `Provenance`, and `/admin`
- added `scripts/validate-data.mjs`
- added 12 tests covering data integrity, hashes, translation provenance, and item localization

Latest translation totals:

| Source | VI keys |
|---|---:|
| Crowdin direct | 1,164 |
| Secondary source | 669 |
| Exact-text Crowdin reuse | 203 |
| **Total usable VI keys** | **2,036 / 10,391 matched** |

Item catalog: 382 VI names, 356 VI descriptions.

## Phase 3 — Admin dry-run analysis expansion ✅

Completed:

- added shared `src/lib/server/import-analysis.js` with no filesystem writes
- JSON dry-run now infers field structure: observed types, present/missing/null counts, and bounded samples
- JSON duplicate-ID detection now also counts missing/empty IDs
- added safe ZIP dry-run analysis using `fflate`
- ZIP limits: 4 MB archive, 1 MB per JSON entry, 8 MB total declared uncompressed, 256 entries
- rejects absolute paths, Windows separators, drive-letter paths, NUL bytes, and `..` path segments
- detects duplicate entries, oversized entries, ignored metadata, invalid UTF-8, and invalid JSON
- reports per-entry JSON structure and duplicate IDs without writing or merging data
- added 7 import-analysis tests (19 tests total)
- added `scripts/smoke-test.mjs` / `npm run test:e2e`: spawns the built adapter-node server on a free local port and checks 30 HTTP routes/actions
- documented adapter-node `ORIGIN` and `BODY_SIZE_LIMIT` requirements for local production previews
- verified production ZIP/JSON form actions return HTTP 200 and reject unsafe archive paths

Still not implemented:

- authentication/authorization
- import commit or persistent staging
- table-specific JSON Schema validation
- translation editing/approval
- persistent change log
- rollback
- general CMS editing

## Phase 4 — Admin authentication ✅

Completed:

- added `src/env.ts` declarations for `ADMIN_PASSWORD_HASH` and `ADMIN_SESSION_SECRET`
- added `src/lib/server/admin-auth.js`: scrypt password hashing/verification, HMAC-SHA256 session signing, expiry checks, and an in-memory login limiter
- added `/admin/login` with sign-in and sign-out
- protected `/admin` and both dry-run actions whenever authentication is configured
- session cookie is `httpOnly`, `SameSite=Strict`, and HTTPS-only when served over HTTPS
- eight-hour session expiry
- five failed logins per client address per 15-minute window (in-memory)
- added `npm run admin:hash` and `.env.example`
- added 5 auth unit tests (24 tests total)
- added `npm run test:auth`: 9 checks against the built server covering redirect, login page, wrong password, session cookie, protected page, dry-run access, unauthenticated denial, logout, and post-logout redirect
- documented setup and limitations in `docs/ADMIN_AUTH.md`

Still not implemented:

- authorization roles or multiple admin identities
- persistent session store or server-side revocation
- import commit or persistent staging
- table-specific JSON Schema validation
- translation editing/approval
- persistent change log
- rollback
- general CMS editing

## Phase 5 — UI, accessibility, and performance pass ✅

Completed:

- added a skip-to-content link and a focusable main landmark
- mobile sidebar now closes with `Escape`, locks background scrolling, leaves the tab order when closed, and reports `aria-expanded` / `aria-controls`
- added `aria-current` to pagination and locale switcher, plus disabled-state metadata on pagination arrows
- added reduced-motion CSS and restored visible focus outlines on inputs/selects
- removed hardcoded sidebar counts and English status text; sidebar/topbar now use normalized metadata and the active locale
- localized homepage statistics, source-status labels, data notes, and admin dry-run labels
- added `tf()` for simple `{placeholder}` message formatting
- cached lowercased search-index fields instead of rebuilding them per query
- cached per-row haystacks for raw-table filtering
- added ETag / `If-None-Match` 304 handling and a longer cache policy to `/api/raw/[table]`
- hardened raw-table path resolution against directory traversal
- added a clear error when normalized data is missing (`npm run data:build`)
- added 4 pagination/query tests (28 tests total)
- extended the HTTP smoke test to 31 checks (including raw API ETag/304)
- added `docs/DEPLOYMENT.md` covering Netlify, Render/Railway/Fly.io, VPS + Docker + Caddy, manual Node hosting, environment variables, HTTPS, and the boundary between a live site and a real-time CMS
- added optional Netlify deployment: `@sveltejs/adapter-netlify`, `DEPLOY_TARGET=netlify` adapter switch, `build:netlify` script, and `netlify.toml` with function `included_files`
- verified the Netlify function locally with Node (home, admin, character detail, raw API all returned 200); `netlify dev` itself cannot run on Termux because its cached Deno binary is not Android-compatible
- initialized a local Git repository and committed the verified project state (`7c07206`); no remote has been configured

## Phase 6 — Character, Tidemark, and enemy depth ✅

Completed:

- identified Vết Triều as SubCard (汐痕); English display name is now Tidemark; identified Cộng Hưởng as HeroStar 0–5
- added normalized `tide-scars.json` (20 cards) from `SubCard`, `SubCardLevel`, `SubCardBreak`, `SubCardTalent*`, and talent pools
- enriched characters with grouped skills (Normal Attack, Skill, Ultimate), resonance variants 1–5, skill level scaling from `HeroTalentLevel`, breakthrough tables, localized voices, talent panels, and linked Tidemarks
- added `/tide-scars` and `/tide-scars/[id]` with level, breakthrough, talent, and effect-tier sliders
- added Unit combat stats, resolved combat skills, and MonsterGrowth sliders to enemy detail pages
- applied documented VI name corrections (`Lưu Phong → Liufeng`, `Yongzhou → Oday`) during normalization; source files remain untouched; corrections are reported in `localization.json`
- added 1 name-correction test
- extended the HTTP smoke test with Tidemark routes

Not implemented:

- admin authorization roles or persistent sessions
- import commit and staging persistence
- table-specific JSON Schema validation
- translation editing/approval, persistent change log, rollback, or general CMS editing

## Phase 7 — Remove Crowdin sync, retheme UI from official site ✅

Completed:

- removed the Crowdin API preview, `CROWDIN_*` environment variables, CLI script, tests, docs, and admin panel; the existing XLIFF translation pipeline is unchanged
- inspected `https://zeroera.global/en/` palette and fonts
- retuned the theme around the official dark background `#0d0f14`, crimson accents (`#c41d3b`, `#e2334f`, `#ff5a74`), neutral grays, and warm off-white
- added self-hosted Archivo Black (`@fontsource/archivo-black`) as the display font; body remains Noto Sans/Inter/system
- updated the favicon, sidebar wave mark, theme-color, hero gradients, buttons, links, focus rings, and section accents
- kept semantic jade/gold accents for verified/warning status but retuned them to the new palette
- re-ran data validation, type checks, unit tests, production build, HTTP smoke test, and auth smoke test

## Phase 8 — Splash art integration ✅ (asset handling superseded by Phase 9)

Completed:

- copied 30 splash files from Downloads into `static/assets/splash/` (9 heroes with animated + still art; 8 Tidemarks with still Sub1 art; 4 Tidemarks with animated Sub1 art)
- resized still PNG artwork to at most 1400 px on the longest side where readable; animated WebP files are kept as supplied
- embedded an asset manifest into normalized character/Tidemark records during `npm run data:build` (hero base from `DataName`, Tidemark assets keyed by linked hero)
- added `SplashArt` component: animated WebP → still PNG → placeholder panel, with a mode badge and broken-image fallback
- added splash art to character and Tidemark detail headers plus Tidemark thumbnails on character pages

## Phase 9 — Asset audit, animation loop repair, deployment-safe derivatives ✅

Supersedes the Phase 8 asset handling, which had left truncated animations and
zero-filled PNG tails.

Completed:

- located the authoritative source at `/storage/emulated/0/ MyDocuments/Zeroera Asset` and audited all 42 files (24 PNG, 18 animated WebP)
- confirmed every source animation declares loop count 0 (infinite), preserves alpha, and preserves frame timing; the playback failures were malformed/truncated files, not loop metadata
- restored the original bytes for the damaged WebP/PNG files; no source file was modified
- repaired 19 invalid files: 13 animations (7 truncated, 6 undecodable) and 6 PNGs with zero-filled `IEND` tails; 11 additional recompressed PNGs were restored to source bytes
- added `scripts/optimize-splash-assets.mjs`: reproducible 480 px derivatives that preserve frame count, duration, alpha, and loop metadata, verified against the source before installation
- reduced the 14 derivative animations from 207.9 MB to 61.1 MB; largest delivered file is 9.5 MB (`OdaySub1_idle.webp`, from 45.7 MB), below Netlify's 10 MB guidance and Cloudflare's 25 MiB limit
- removed six `.gitignore` exclusions that would have omitted animations from Git-based production builds
- added `scripts/validate-assets.mjs` with JSON report and centralized manifest generation, including source comparison, entity mapping, duplicate detection, and broken-reference checks
- added `tests/assets.test.mjs` covering PNG completeness, WebP frame counts, infinite loops, alpha, deployment size, entity paths, and source/derivative parity
- added `SplashArt` eager loading / `fetchpriority="high"`, `decoding="async"`, reduced-motion still fallback, broken-animation fallback, and placeholder state
- extended the production smoke test with animation bytes/MIME/frame/loop checks and page-reference checks
- mapped 35 splash assets to 10 playable characters; documented 12 characters without supplied art and five reserve characters that have no playable `Hero` row
- inspected 12 representative frames from the 61-minute external reference video; it is not integrated because no video element or deployment-ready clip exists, and a full-pass ffmpeg decode logged H.264 stream errors

Results:

- 42 source files, 35 used splash assets, 36 delivered static assets including the favicon
- 16/16 animations verified, 16/16 decoded frame-by-frame with ffmpeg, 19/19 still PNGs verified
- source comparison: 21 identical, 14 derived, 0 different, 7 not in project (5 reserve renders + 2 Severin duplicates)
- asset validator: 0 errors, 0 warnings, 0 missing references
- production smoke test: 39 checks passed
- adapter-node and Netlify production builds passed; no build file exceeds 25 MB
- reference video: 12 representative frames inspected from 00:05 to 01:00; not integrated, and full-pass decode logged H.264 errors

Documentation:

- `docs/ASSET_AUDIT_AND_REPAIR.md`
- `docs/asset-manifest.json`
- `docs/asset-validation-report.json`
- `docs/asset-derivatives.json`

## Rust migration Phase 1 — Toolchain, contracts, source verification ✅

Approved separately from the application phases. This phase did not replace or
modify any TypeScript workflow.

Completed:

- installed Rust 1.100.1, Cargo 1.100.1, rustfmt 1.11.0, and clippy 0.1.100 in Termux
- added the isolated `tools/zeroera/` workspace and `contracts/v1/` JSON Schemas
- added the read-only `zeroera source verify` operation for both source manifests
- verifies primary paths relative to the repository root and secondary paths relative to `data/secondary`
- rejects absolute paths and parent-directory traversal in manifest entries
- emits a versioned envelope with operation IDs, timestamps, inputs, summary, reports, structured errors, and warnings
- added `npm run rust:build`, `npm run rust:test`, and `npm run rust:source-verify`
- added `tools/zeroera/.gitignore` for the Rust build directory
- tested the mismatch path with a temporary fixture: `status: failed`, `exitCode: 1`, `SOURCE_HASH_MISMATCH`

Verification:

```text
cargo fmt --check                  passed
cargo clippy --all-targets -D warnings
                                   passed
cargo test                         10 passed, 0 failed
npm run rust:source-verify         8/8 listed files verified, 0 errors
temporary mismatch fixture         exit 1, SOURCE_HASH_MISMATCH
```

The contract schemas parse as JSON, but a full JSON Schema validator is not
installed; schema validation and TypeScript consumption remain Phase 2 work.
Rust is not in the SvelteKit, Netlify, or runtime path yet.

Documentation: `docs/RUST_PHASE_1.md` and `contracts/README.md`.

## Rust migration Phase 2 — Contract validation, inventory, artifact parity ✅

Scope approved separately from the application phases and from deployment.
Phase 2 remains uncommitted in the working tree.

Completed:

- added full draft 2020-12 JSON Schema validation through the `jsonschema` Rust crate as a test-only dependency
- meta-validated the published envelope, `source.verify`, and `inventory` schemas
- validated successful, failed, warning-only, fixture, and real-repository operation envelopes against the published schemas using an offline schema registry
- added `contracts/v1/inventory.schema.json` without changing the v1 envelope or `source.verify` contract
- added the read-only `zeroera inventory` command for 156 source tables and 16 existing normalized files
- added `scripts/check-rust-parity.mjs` and `npm run rust:parity`
- added `npm run rust:inventory`

Verification:

```text
cargo fmt --check                  passed
cargo clippy --all-targets -D warnings
                                   passed
cargo test                         12 unit + 6 contract tests passed, 0 failed
npm run rust:inventory             156 tables / 14,286 records; 16 normalized files;
                                   status warning; 0 errors; 5 known empty-table warnings
npm run rust:parity                source table index exact match;
                                   normalized hashes/counts and meta counts exact match;
                                   no files written
npm run rust:source-verify         8/8 listed files verified, 0 errors
```

Rust now reproduces the TypeScript source table index exactly and fingerprints
the existing normalized artifacts. Rust does not yet generate the normalized
entity files, so full producer parity remains unproven and no data integration
is authorized. The TypeScript pipeline remains authoritative.

Documentation: `docs/RUST_PHASE_2.md`, `contracts/README.md`, and
`tools/zeroera/README.md`.

## Rust migration Phase 3 — Source importer and schema detection ✅

Completed and committed separately. The operation is read-only and does not
produce normalized domain entities.

- added `zeroera schema detect --root PATH`, reading all 156 extracted source
  tables and inferring field presence, nullability, JSON type counts, array item
  types, object keys, nesting depth, exact ID fields, duplicate IDs, and ID
  uniqueness
- added `contracts/v1/schema-detect.schema.json` without changing the v1
  envelope, `source.verify`, or `inventory` contracts
- added fixture and real-repository contract-conformance tests, including nested
  shapes, nulls, duplicates, non-object rows, and empty tables
- extended `npm run rust:parity` with schema-level comparisons against
  `tables-index.json`
- added `npm run rust:schema-detect`

Verification:

```text
cargo fmt --check                  passed
cargo clippy --all-targets -D warnings
                                   passed
cargo test                         15 unit + 8 contract tests passed, 0 failed
schema detect                      156 tables / 14,286 records
                                   1,413 field entries / 664 unique field names
                                   0 duplicate-ID tables / 0 mixed-type fields
                                   5 known empty-table warnings
                                   errors: 0; exitCode: 0
npm run rust:parity                schema counts, field names, ID fields,
                                   records, bytes, and empty-table flags exact
```

Documentation: `docs/RUST_PHASE_3.md`, `contracts/README.md`, and
`tools/zeroera/README.md`.

## Rust migration Phase 4 — Source validation and non-destructive normalization ✅

Completed and committed separately. The default paths are read-only; writes
require an explicit new `--out` directory.

- added a shared source-table importer that preserves complete rows and unknown
  fields
- added `zeroera source validate --root PATH` with the Phase 3 structural checks
  plus 17 explicit referential checks; unresolved references are warnings
- added `zeroera normalize tables [--root PATH] [--out PATH]`: dry-run by
  default, canonical lossless staging copy only when `--out` is supplied
- the staging writer refuses the repository root, `data/source`,
  `data/normalized`, and `.git`, requires a new output path, and finalizes by
  rename only after every file and the manifest are written
- added `contracts/v1/source-validate.schema.json` and
  `contracts/v1/normalize-tables.schema.json` without changing the v1 envelope
  or existing operation contracts
- added `npm run rust:source-validate` and `npm run rust:normalize-tables`

Verification:

```text
cargo fmt --check                  passed
cargo clippy --all-targets -D warnings
                                   passed
cargo test                         20 unit + 12 contract tests passed, 0 failed
source validate                    156 tables / 14,286 records
                                   7,581 references checked / 12 unresolved
                                   0 structural errors; 5 known empty tables
                                   7 warnings; errors: 0; exitCode: 0
normalize tables (dry-run)         156 tables / 14,286 records
                                   156 planned files
                                   source 5,928,775 bytes
                                   normalized 6,573,572 bytes
                                   0 errors / 0 warnings; outputs: 0
npm run rust:parity                existing parity checks still exact
```

Unresolved references are 9 `Stage.MonsterPreview` values and 3
`Drop.DropPoolIds` values. The former is the known source gap; the latter is
reported rather than silently repaired and is not checked by the current
TypeScript validator.

Rust still does not produce the TypeScript domain entity files. The Phase 2
producer-parity gate remains in force.

Documentation: `docs/RUST_PHASE_4.md`, `contracts/README.md`, and
`tools/zeroera/README.md`.

## Rust migration Phase 5 — Version diff and Beta-safe comparison ✅

Completed and committed separately. The operation is read-only and preserves
both snapshots unchanged.

- added `zeroera version diff --base PATH --target PATH`; each path may be a
  repository root or a direct JSON table directory
- compares tables by name and records by exact `ID`/`id`/`Key`/`key` plus a
  canonical content SHA-256
- missing records and tables are classified as missing/incomplete by default;
  only explicit `--base-complete`/`--target-complete` flags permit
  added/removed classification
- malformed snapshots always override a completeness flag
- reports unkeyed tables, duplicate IDs, and unkeyed rows instead of matching
  by position
- added `contracts/v1/version-diff.schema.json` without changing the v1
  envelope or existing operation contracts
- added `npm run rust:version-diff`

Verification:

```text
cargo fmt --check                  passed
cargo clippy --all-targets -D warnings
                                   passed
cargo test                         22 unit + 14 contract tests passed, 0 failed
version diff --base . --target .   156 tables / 14,286 records
                                   14,286 unchanged / 0 changed
                                   0 added / 0 removed / 0 missing / 0 unverified
                                   0 errors / 0 warnings; exitCode: 0
```

No TypeScript code consumes the diff, and no source version was modified.

Documentation: `docs/RUST_PHASE_5.md`, `contracts/README.md`, and
`tools/zeroera/README.md`.

## Rust migration Phase 6 — Asset inventory and metadata validation ✅

Completed and committed separately. The operation is read-only; no asset was
overwritten, deleted, or renamed.

- added `zeroera assets inventory` with SHA-256 and byte inventory of `static`
- added PNG/APNG metadata inspection: chunk bounds, CRC-32, IHDR dimensions,
  color/transparency, acTL frames/loops, fcTL durations, IEND, trailing bytes
- added WebP/animated WebP metadata inspection: RIFF size, chunk bounds, VP8X
  canvas/flags, ANIM loop, ANMF frames/durations, alpha
- added SVG root and width/height/`viewBox` inspection
- added optional manifest validation: path existence, unique paths, hash/byte
  match, declared total, and unmanifested static assets
- added optional `--source` validation of original hashes; requires
  `--manifest`, resolves paths under `--root` unless absolute, and never deletes
  or moves source files
- added `contracts/v1/assets-inventory.schema.json` without changing the v1
  envelope or existing operation contracts
- added `npm run rust:assets-inventory`

Verification:

```text
cargo fmt --check                  passed
cargo clippy --all-targets -D warnings
                                   passed
cargo test                         25 unit + 15 contract tests passed, 0 failed
assets inventory                   36 files / 129,866,341 bytes
                                   16 animations / 16 infinite loops
                                   1 vector / 1,768 total frames
                                   0 invalid
                                   36 manifest entries; 0 missing, 0 hash
                                   mismatches, 0 unlisted, 0 total mismatches
                                   0 errors / 0 warnings; exitCode: 0
```

The optional source comparison was covered by a temporary fixture test, not by
a full read of the 294.8 MiB original asset directory. No TypeScript code
consumes the Rust inventory, and the existing `npm run assets:validate`
workflow remains active.

Documentation: `docs/RUST_PHASE_6.md`, `contracts/README.md`, and
`tools/zeroera/README.md`.

## Rust migration Phase 7 — Localization layering and gap analysis ✅

Completed and committed separately. The operation is read-only and generates no
translation text.

- added `zeroera localization audit` over TextMap, XLIFF, secondary VI/EN,
  legacy VI, item catalog, and Hero names
- reimplemented VI precedence: Crowdin → secondary text → exact Crowdin reuse →
  legacy → exact legacy reuse
- applied only the documented `Lưu Phong → Liufeng` and `Yongzhou → Oday`
  corrections
- recomputed XLIFF coverage/context/conflict statistics and EN coverage
- reported story gaps from the existing TypeScript story projection when
  available
- compared all major counts with `data/normalized/localization.json` and
  reported mismatches instead of normalizing them away
- added `contracts/v1/localization-audit.schema.json` without changing the v1
  envelope or existing operation contracts
- added `npm run rust:localization-audit`

Verification:

```text
cargo fmt --check                  passed
cargo clippy --all-targets -D warnings
                                   passed
cargo test                         26 unit + 16 contract tests passed, 0 failed
localization audit                 10,396 zh keys
                                   10,237 VI usable / 159 missing
                                   Crowdin 1,164; secondary 669;
                                   reuse-crowdin 203; legacy 8,201
                                   60 corrections (52 + 8)
                                   858 EN keys
                                   1,214 story records / 528 without VI
                                   oracle mismatches: 0
                                   0 errors / 0 warnings; exitCode: 0
```

The story-gap count depends on the existing TypeScript story projection. Rust
does not yet produce story records independently, and the TypeScript i18n path
remains authoritative.

Documentation: `docs/RUST_PHASE_7.md`, `contracts/README.md`, and
`tools/zeroera/README.md`.

## Rust migration Phase 8 — TypeScript-facing operation runner ✅

Completed and committed separately. The runner is not wired into any request
path.

- added `src/lib/server/rust-operations.js` with an explicit Rust operation
  whitelist and `execFile` argument arrays (no shell)
- enforced positive timeouts and bounded output buffers
- added a lightweight v1 envelope guard; full JSON Schema validation remains
  in Rust contract tests
- returned structured errors for missing binaries, timeouts, oversized output,
  invalid JSON, invalid contracts, and failed Rust operations
- added explicit caller-provided TypeScript fallback that retains the Rust
  error; no implicit fallback
- added six runner tests

Verification:

```text
npm run check                     0 errors, 0 warnings
node --test tests/rust-operations.test.mjs
                                  6 passed, 0 failed
npm test                          41 tests: 40 passed, 0 failed, 1 skipped
```

No route, loader, form action, admin endpoint, or UI imports the runner, and no
Rust operation is in an HTTP request path.

Documentation: `docs/RUST_PHASE_8.md`.

## Rust migration Phase 9 — Documentation reconciliation and Node runtime decision ✅

Completed and committed separately. No data, normalized output, or asset was
modified.

- reconciled `README.md` VI coverage from 2,036 to 10,237 usable keys of 10,396
- reconciled VI canonical-name corrections from 12 to 60 occurrences
- reconciled the story gap from 1,154 to 528 records
- set `netlify.toml` `NODE_VERSION` to `24`, matching the local runtime,
  `@types/node` 24, the Dockerfiles, and `docs/DEPLOYMENT.md`
- documented the remaining stale UI media claims and why they are deferred:
  the Svelte/i18n files contain uncommitted work, the `428` denominator is
  unverified, and the UI direction awaits the Nanoka reference analysis
- marked `docs/PHASE_0_AUDIT.md` as historical and `docs/UI_ENGINEERING_AUDIT.md`
  as pending Nanoka reconciliation

Verification:

```text
npm run build:netlify              passed; Netlify function generated
```

The home/admin `0` verified-media display, the `428 slots registered` hint, and
the placeholder-only admin media text remain intentionally deferred. Verified
asset evidence is 36 delivered files (35 mapped splash assets plus favicon).

Documentation: `docs/DOCUMENTATION_RECONCILIATION.md`.

## Rust migration Phase 10 — Full local verification ✅

Completed and committed separately. No deployment was performed.

- rebuilt adapter-node and Netlify production outputs
- ran the complete JavaScript, Rust, data, HTTP smoke, auth smoke, parity, and
  source-manifest checks
- recorded the remaining browser-only QA items

Verification:

```text
npm run check                     0 errors, 0 warnings
npm test (ZEROERA_ASSET_DIR set)   41 passed, 0 failed, 0 skipped
npm run data:validate             passed; 2 known warnings
npm run build                     passed
npm run test:e2e                  39 HTTP checks passed
npm run test:auth                 9 auth checks passed
npm run build:netlify             passed
cargo fmt --check                 passed
cargo clippy --all-targets -D warnings
                                  passed
cargo test                        26 unit + 16 contract tests passed, 0 failed
npm run rust:parity               PASS; no repository files written
npm run rust:source-verify        8/8 verified; 0 errors
```

Not verified: real browser animation playback, reduced-motion behavior,
navigation/refresh, console errors, mobile performance, and production
headers/ETag/MIME/cache behavior. No browser automation is available, and no
deployment was performed.

Documentation: `docs/RUST_PHASE_10.md`.

## Rust migration Phase 11 — Nanoka UI/UX reference analysis ✅

Completed and committed separately. This is analysis only; no redesign was
implemented.

- reviewed the public HTML shell, CSS bundles, navigation layout, home route,
  character catalog, and version-diff route of `https://hsr.nanoka.cc/`
- documented a 14-point analysis covering IA, home hierarchy, catalogs,
  filtering, cards/media, detail density, typography, color/status, spacing,
  responsive behavior, loading/error states, motion/accessibility,
  localization, and performance/SEO/monetization
- recorded what to adopt, adapt, and avoid for Scarlet Tide
- explicitly limited conclusions to code and design tokens because no browser
  automation or screenshot capture was available

Key reference patterns: URL-backed filter state, active filter chips,
`aria-live` result counts, combined-mobile/split-desktop version diffs,
grouped field-level changes, semantic status colors, 44px controls, and
reduced-motion support. Key anti-patterns: a ten-item top-level navigation,
client-only rendering with a megabyte-scale inline payload, generic route
metadata, five unsubsetted Google font families, and color-only diff status.

Documentation: `docs/NANOKA_UI_UX_ANALYSIS.md`.

## Local hosting and secure remote access ✅

Completed on 2026-12-07. No source data or asset was moved or uploaded.

- audited the Termux/Android runtime, SvelteKit build, auth, network, and tunnel options
- configured the existing admin auth with a generated scrypt password verifier and 32-byte HMAC secret; the one-time password is in gitignored `.runtime/admin-password.txt`
- added a supervised production server bound to `127.0.0.1:3000`
- added a Cloudflare Quick Tunnel workflow with HTTPS at the Cloudflare edge
- verified public HTML routes, nested admin login, static WebP delivery, HTTPS admin redirect, Secure/HttpOnly session cookies, and rejection of unauthenticated admin actions
- verified direct access to the internal port from the device network address is refused
- added response hardening: nosniff, frame denial, referrer policy, permissions policy, minimal CSP, and HSTS
- added `scripts/zeroera-local-hosting.sh`, `scripts/setup-local-admin-auth.mjs`, and `scripts/check-public-access.mjs`
- documented the audit, startup/shutdown/recovery, domain limitations, and Termux reliability

Current public URL is stored in `.runtime/public-url`; Quick Tunnel hostnames change when the tunnel restarts. A stable hostname requires a user-owned Cloudflare account, domain, and named tunnel, which were not configured.

Verification:

```text
node scripts/check-public-access.mjs   passed (routes, asset, headers, admin)
hosting status                        app + supervisor + tunnel running
internal port direct access            connection refused (expected)
npm run test:e2e                      39 checks passed
npm run test:auth                     9 checks passed
npm run check                         0 errors, 0 warnings
```

Documentation: `docs/LOCAL_HOSTING_INFRASTRUCTURE_AUDIT.md` and
`docs/LOCAL_HOSTING_AND_TUNNEL.md`.

## Cloudflare 1033 diagnosis and tunnel auto-recovery ✅

Completed on 2026-12-07. The SvelteKit server was healthy; the failure was
intermittent loss of the Cloudflare Tunnel connector.

- diagnosed server and tunnel separately before restarting anything
- found repeated cloudflared QUIC `no recent network activity` timeouts followed by successful reconnects
- added an independent tunnel supervisor with 5–60 second bounded restart backoff
- added connector-loss detection: three consecutive 30-second checks with zero HA connections replaces cloudflared
- added server HTTP-health detection: three failures 90 seconds apart restarts a hung Node process
- added URL tracking in `.runtime/public-url` plus `.runtime/url-changes.log`
- added restart counters and timestamps to the structured `status` JSON
- added last health success/failure and recent error lines to `status`
- changed logs to append and rotate at 5 MiB instead of truncating on restart
- added `recover` and kept `down`/`up` as full lifecycle commands

Verification:

```text
kill cloudflared                  supervisor restarted it; URL updated
kill node                          server supervisor restarted it
recover on healthy processes       no duplicates, no URL churn
full down -> up                   both supervisors restarted cleanly
host:status                        valid JSON, no issues
public access check               passed (routes, headers, admin auth)
external fetch of current URL     succeeded
old URL after hostname change      HTTP 530 / 1033-class failure
```

Current URL is runtime state, not documentation: `scripts/zeroera-local-hosting.sh url`.
Quick Tunnel hostnames still change after a tunnel restart. Android may still terminate Termux; no 24/7 guarantee is claimed.

Documentation: `docs/TUNNEL_1033_DIAGNOSIS_AND_RECOVERY.md` and
`docs/LOCAL_HOSTING_AND_TUNNEL.md`.

## Verification log

Commands run from the project root:

```text
npm run data:build
  passed — 156 tables / 14,286 records
  16 normalized files / 15.90 MB

npm run data:validate
  passed
  5 primary + 3 secondary source files verified
  2 warnings:
    - 528 story records have no VI text in supplied sources
    - 9 Stage.MonsterPreview references are unresolved

npm run check
  0 errors, 0 warnings

npm test
  34 passed, 0 failed, 1 skipped by default (optional source-folder parity test)
  35/35 passed with ZEROERA_ASSET_DIR set

npm run assets:validate -- --source "/storage/emulated/0/ MyDocuments/Zeroera Asset"
  passed — 36 assets, 16 animations, 0 errors, 0 warnings
  source: 21 identical, 14 derived, 0 different, 7 not in project

npm run build
  passed — adapter-node production build

npm run test:e2e
  39 checks passed — routes, unknown-route 404, raw API ETag/304,
  JSON/ZIP dry-run, served animation bytes/loop/MIME, PNG completeness,
  favicon MIME, character/Tidemark animation references

npm run test:auth
  9 checks passed — login redirect, login page, wrong password, session cookie,
  protected admin page, authenticated dry-run, unauthenticated denial, logout,
  post-logout redirect

npm run build:netlify
  passed — Netlify function and publish directory generated

Netlify function direct test
  /, /admin, /admin/login, /characters/3001, /story/avg-1, /api/raw/Hero: 200
  /not-a-route: 404
  POST /admin?/inspect: 200

production smoke test
  /, characters, skills, equipment, items, source items, enemies, buffs,
  drops, recipes, story, stages, search, database, admin, raw API:
  HTTP 200
  unknown route: HTTP 404

admin dry-run smoke test
  POST /admin?/inspect: HTTP 200
  POST /admin?/inspectZip: HTTP 200
  ZIP traversal entry flagged; duplicate IDs reported; no writes
```

## Deployment status (2026-12-07)

Not committed or deployed from this working tree.

- `static/assets/splash`: 35 files on disk, 24 tracked, 11 untracked, 0 ignored.
- The 11 untracked files must be committed before a Git-based deployment. See
  `docs/ASSET_AUDIT_AND_REPAIR.md` §13 for the exact paths and checklist.
- Stable splash paths use ETag revalidation; no long-lived immutable
  `Cache-Control` is set. Do not add an immutable CDN rule for `/assets/splash/*`
  unless the filenames become content-hashed.
- Manual desktop/mobile browser QA for continuous looping, reduced-motion
  fallback, navigation/refresh, and console errors remains outstanding.
- The external reference video is not a deployment asset. It is a 61-minute
  640×298 H.264/AAC file with decode errors in some segments.

## Current limitations / next work

Blocked by source data:

- no complete canonical Vietnamese master
- no official English localization
- verified splash mapping for 10 playable characters; no supplied skill/equipment/item/enemy/UI/story art to map
- five reserve-character renders have no playable `Hero` row and remain outside the website
- 5 empty source tables
- 9 unresolved `Stage.MonsterPreview` references
- no formal JSON Schemas for all 156 tables

Not implemented:

- admin authorization roles / multiple identities
- persistent admin sessions and server-side revocation
- import commit and staging persistence
- table-specific JSON Schema validation
- translation editing and approval workflow
- persistent change log
- rollback
- general CMS editing

Recommended next phase:

1. Add a persistent import staging store (and decide whether admin sessions should move to it).
2. Add table-specific JSON Schemas for the most important source tables.
3. Extend the verified splash manifest to skill/equipment/item/enemy/UI/story art when those source assets are supplied.
4. Expand Vietnamese coverage only from human-reviewed sources, never by silent machine translation.
5. Add browser-level end-to-end tests for locale switching, filters, pagination, and search.
6. Complete manual browser QA (animation playback, reduced motion, navigation/refresh, console errors, mobile performance) and, after deployment approval, verify production headers, MIME types, ETag behavior, and splash caching.
