# Repository audit

Date: 2026-12-11
Branch: `refactor/repository-optimization` (based on `origin/main` at `4afb5a0`)
Method: full inventory of tracked and ignored content, checksum duplicate detection,
dependency and secret scans, JSON validation, data build/validate, Rust tests and
parity harness, production build, smoke test and a locale regression pass.

No file was classified as useless from its name, size or modification time alone.
Every removal decision below is backed by a usage search or a checksum.

## 1. Inventory

Tracked content at the start of the audit: **746 files / 299.0 MB**.

| Area | Files | Size | Notes |
| --- | ---: | ---: | --- |
| `static/assets` | 72 | 269.8 MB | Original game art (WebP 206 MB, PNG 69 MB). Required. |
| `data/source` | 161 | 7.15 MB | TextMap, game tables, XLIFF, archives. Immutable source. |
| `qa/baselines` | 30 | 6.13 MB | Playwright visual baselines. Required by QA. |
| `data/localization` | 56 | 5.30 MB | Registry, intelligence, candidates, audit reports. |
| `data/reference` | 1 | 3.38 MB | Legacy Cloudflare dist archive. Recovery source. |
| `data/crowdin` | 27 | 2.07 MB | Crowdin exports (en/en-US, vi/vi-VN). |
| `data/secondary` | 5 | 1.61 MB | Secondary translation sources + hashes. |
| `docs` | 37 | 0.81 MB | Documentation. |
| `tools/zeroera` | 20 | 0.31 MB | Rust CLI (verified: 25 unit tests pass). |
| `qa/src` | 29 | 0.28 MB | QA harness sources. |
| `data/assets` | 11 | 0.25 MB | Asset inventories and registries. |
| `scripts` | 22 | 0.25 MB | Build, sync, asset and operations scripts. |
| `src/lib` | 48 | 0.24 MB | Components, server layer, shared helpers. |
| `src/routes` | 62 | 0.19 MB | SvelteKit routes and server loads. |
| `tests` | 25 | 0.15 MB | `node:test` suites. |
| `contracts` | 10 | 0.05 MB | JSON schemas for Rust operations and assets. |
| `config`, `.github`, `.agents`, `static/data`, `static/placeholders` | 16 | 0.09 MB | Deployment example, workflows, skills, manifest, placeholders. |

Ignored, regenerable local directories (not part of the repository content):
`node_modules` (93 MB), `.svelte-kit` (129 MB), `build` (125-273 MB depending on
adapter), `data/normalized` (19.8 MB), `.runtime` (255 MB, self-ignored),
`.netlify` (3.1 MB), `.env`/`.env.save` (secrets, ignored).

## 2. Classification

| Class | Content |
| --- | --- |
| CORE | `src/`, `data/source/`, `scripts/build-data.mjs`, `data/localization/languages.json`, `data/crowdin/file-map.json`, `static/assets`, `package.json` + lockfile |
| REQUIRED | `tests/`, `qa/`, `contracts/`, `tools/zeroera`, `.github/workflows`, `netlify.toml`, `crowdin.yml`, `config/domain.example.env`, `static/placeholders`, `static/data/assets/asset-manifest.json` |
| OPTIONAL | Six design-system components that are documented but not mounted (see F-06), `data/reference/*.zip` (recovery archive), `PROGRESS.md` (phase log) |
| REDUNDANT (intentional) | `data/crowdin/en` vs `en-US`, `data/crowdin/vi` vs `vi-VN` (byte-identical; legacy fallback paths promised by `data/crowdin/README.md`) |
| OBSOLETE | None proven. No tracked file failed a usage search as a whole file. |
| GENERATED | `data/normalized/*`, `build/`, `.svelte-kit/`, `.netlify/`, `.runtime/`, `data/operations/*-state.json`, `data/imports`, `data/assets/r2-import-*.json` (untracked local reports) |
| TEMPORARY | None tracked (no `*.bak`, `*~`, `*.orig`, `*.tmp`, `*.swp` found) |
| UNKNOWN | None left undecided; every group above has evidence. |

## 3. Findings

Severity: **high** = functionality/correctness risk, **medium** = maintainability or
consistency risk, **low** = cosmetic or informational.

| ID | Finding | Severity | Evidence | Resolution |
| --- | --- | --- | --- | --- |
| F-01 | `countUsableStrings`/`collapse`/`commonIdField` duplicated between `scripts/crowdin/sync-languages.mjs` and `scripts/localization/audit-sync.mjs` | medium | identical code in both files | **Fixed**: moved to `scripts/localization/language-registry.mjs`; both import it; unit tests added |
| F-02 | Dead code in `LanguageSelector.svelte` (`progressBarHtml`, `loading`, `error`) and unused `sha256File` in `audit-sync.mjs` | low | no reference in the file or elsewhere | **Fixed**: removed |
| F-03 | `.filter(Boolean).join(' ').toLowerCase()` repeated in 8 `+page.server.ts` files | medium | 8 occurrences | **Fixed**: `src/lib/search-text.ts` + tests |
| F-04 | Documentation points at `docs/asset-manifest.json`, `docs/asset-validation-report.json`, `docs/ASSET_AUDIT_AND_REPAIR.md`, which do not exist | low | path existence check | **Fixed**: references updated to `static/data/assets/asset-manifest.json`, `data/assets/asset-validation-report.json`, `docs/ASSET_R2_PIPELINE.md` |
| F-05 | Byte-identical legacy Crowdin directories `en`/`vi` | low | SHA-256 checksum pairs | **Kept**: documented compatibility promise; removing saves 1 MB but changes fallback behaviour |
| F-06 | Six components are referenced only by design docs, never mounted: `AnchorTabs`, `EntityGrid`, `LocalizedText`, `Provenance`, `StatCard`, `TidemarkTalent` | low | `git grep` shows only docs references | **Kept** as documented design-system inventory (12 KB). Deleting them would contradict active design docs with no size benefit. Recorded as OPTIONAL. |
| F-07 | Rust unit test `localization::tests::reproduces_the_typescript_localization_counts` fails against the TypeScript oracle (e.g. `vi.sourceCounts.crowdin` 1164 vs 1172, `enKeys` 858 vs 10102) | medium | `cargo test` output; pre-existing on `main`, unrelated to this refactor | **Pending**: read-model parity harness still passes; fixing the Rust localization counter needs a dedicated, separately reviewed change |
| F-08 | Data warnings: 528 story records have no Vietnamese text in any supplied source; 9 `Stage.MonsterPreview` references unresolved | low | `npm run data:validate` | **Pending/accepted**: shown honestly by the UI (ZH fallback); not fabricated |
| F-09 | Untracked generated reports `data/assets/r2-import-*.{json,md}` in the worktree | info | `git status` | **Left untouched**: user-owned files, not created by this task |
| F-10 | Five empty source game tables (`Activity`, `Blueprint`, `EquipLevelUP`, `SkinVoice`, `VoiceFestival`) | info | 0-byte identical JSON | **Kept**: immutable source data; reference integrity and table inventory depend on them |

## 4. Structural checks performed

- `npm ls --depth=0`: all declared dependencies present; every runtime dependency
  (`@fontsource/archivo-black`, `fflate`, `pinyin-pro`) is imported by code.
- `npm ci --dry-run`: lockfile matches `package.json`.
- `npm audit --omit=dev`: 0 vulnerabilities.
- JSON validation: 272 tracked JSON/JSONL files, all valid.
- Workflow integrity: 6 workflows, every referenced `scripts/`, `tests/`, `qa/`
  path exists.
- No missing, extraneous or circular module was found in `src/lib`.

## 5. Conclusion

The repository is already cohesive: one application package, one separate QA
harness, one Rust tool, one data pipeline. The inefficiencies were local
(duplicated helpers, dead lines, stale doc paths) and have been corrected. The
remaining pending items (Rust counter parity, data warnings) are pre-existing
and recorded rather than silently "fixed".
