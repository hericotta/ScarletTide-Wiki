# Performance report

Date: 2026-12-11
Branch: `refactor/repository-optimization`
Platform: Android/Termux, Node 24, `@sveltejs/adapter-node`

## 1. Method

The same metrics script was run before and after the changes on the same
machine, against a fresh production build:

- JS chunks and bytes, plus gzip size (`zlib.gzipSync` per file).
- Total client output (JS + copied static assets).
- `build/` size and wall-clock build time.

No number below is a guess: both columns come from the same script.

## 2. Before / after

| Metric | Before | After | Delta |
| --- | ---: | ---: | ---: |
| JS chunks | 58 | 58 | 0 |
| JS raw | 486 KB | 486 KB | 0 |
| JS gzip | 165 KB | 165 KB | 0 |
| Client files | 148 | 148 | 0 |
| Client output (raw) | 276,923 KB | 276,923 KB | 0 |
| `build/` size | 273.4 MB | 273.4 MB | 0 |
| Build time | 30.7 s | 30.9 s | +0.2 s (noise) |

**No performance improvement is claimed.** The changes are server-side and
documentation-only; they do not alter the client bundle. The measurements
confirm there is **no regression**.

## 3. Where the weight actually is

- `build/` is 273 MB because all 270 MB of `static/assets` are copied into it.
  That is original game art, not code.
- JavaScript is 165 KB gzip in total across 58 route-level chunks, which is
  already small; SvelteKit's default per-route splitting is in effect.
- The server caches every normalized JSON file on first read
  (`src/lib/server/data.ts`), so repeated requests do not re-parse 19.8 MB of
  JSON.

## 4. Functional regression evidence

| Check | Result |
| --- | --- |
| `svelte-check` | 0 errors, 0 warnings |
| `npm test` | 175 tests: 174 pass, 0 fail, 1 skipped |
| Smoke test (`npm run test:e2e`) | 40 checks pass (all main routes, admin dry-runs, raw API ETag/304) |
| Locale regression (6 routes x vi/en/zh) | PASS: all 200, correct `<html lang>` (`vi`, `en`, `zh-Hans`), `/api/locale/en` returns 303 with cookie, rendered content differs per locale |
| `npm run data:validate` | PASS (2 pre-existing warnings) |
| Rust read-model parity (`npm run rust:parity`) | PASS |

## 5. Not done (recorded, not claimed)

- Lossless/`lossy` recompression of the 270 MB of WebP/PNG art: would change
  asset bytes and needs visual review; no gain is claimed for code work.
- Manual chunk splitting or lazy loading of the large JSON indexes: the current
  bundle is already small and data is server-side.
