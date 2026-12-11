# Restructure report

Date: 2026-12-11
Branch: `refactor/repository-optimization`
Base: `origin/main` @ `4afb5a0`

## 1. Current structure (before)

```text
.
├── .agents/skills/            # agent skill instructions
├── .github/workflows/         # 6 CI/CD workflows
├── config/                    # domain deployment example env
├── contracts/v1/              # JSON schemas (Rust ops, assets, localization)
├── data/
│   ├── assets/                # asset inventory, registries, validation report
│   ├── crowdin/               # Crowdin exports + file-map + sync status
│   ├── localization/          # registry, intelligence, candidates, audit reports
│   ├── reference/             # legacy Cloudflare dist archive
│   ├── secondary/             # secondary translation sources + hashes
│   └── source/                # immutable game source data
├── docs/                      # engineering, localization, UI, operations docs
├── qa/                        # separate Playwright QA harness (own package)
├── scripts/                   # build, crowdin, localization, assets, operations
├── src/
│   ├── lib/                   # components, server layer, shared helpers
│   └── routes/                # SvelteKit routes (list/detail/admin/api)
├── static/                    # public assets, placeholders, runtime manifest
├── tests/                     # node:test suites
├── tools/zeroera/             # Rust CLI
├── crowdin.yml, netlify.toml, package.json, vite.config.ts, tsconfig.json
└── README.md, PROGRESS.md
```

## 2. Proposed structure

The audit found **no directory that is misplaced, duplicated in purpose, or
fragmented**. Source (`src/`), data (`data/` by origin), scripts (`scripts/` by
domain), tests, docs, QA and the Rust tool are already separated by
responsibility, with generated output excluded from Git. A redesign would be
churn without benefit, so the proposal is to **keep the tree** and only:

- add `docs/audit/` for this refactor evidence;
- keep shared logic in existing modules instead of adding parallel layers.

## 3. Structure after implementation

```text
.
├── docs/audit/                # NEW: this audit, 7 reports
├── src/lib/search-text.ts     # NEW: shared haystack normalization
└── (everything else unchanged)
```

## 4. Old path → new path mapping

No tracked file or directory was moved. The only path corrections are
documentation references:

| Document | Old reference | New reference |
| --- | --- | --- |
| `README.md` | `docs/ASSET_AUDIT_AND_REPAIR.md` | `docs/ASSET_R2_PIPELINE.md` |
| `docs/DOCUMENTATION_RECONCILIATION.md` | `docs/asset-manifest.json` | `static/data/assets/asset-manifest.json` |
| `docs/DOCUMENTATION_RECONCILIATION.md` | `docs/asset-validation-report.json` | `data/assets/asset-validation-report.json` |
| `docs/DOCUMENTATION_RECONCILIATION.md` | `docs/ASSET_AUDIT_AND_REPAIR.md` | `docs/ASSET_R2_PIPELINE.md` |
| `docs/DEPLOYMENT.md` | `docs/ASSET_AUDIT_AND_REPAIR.md` | `docs/ASSET_R2_PIPELINE.md` |
| `contracts/README.md` | `docs/asset-manifest.json` | `static/data/assets/asset-manifest.json` |
| `docs/RUST_PHASE_6.md` | `docs/asset-manifest.json` | `static/data/assets/asset-manifest.json` |

## 5. Merged modules

| Merge | Before | After |
| --- | --- | --- |
| String counting | `countUsableStrings` in `sync-languages.mjs` **and** `audit-sync.mjs` | one export in `scripts/localization/language-registry.mjs`; `sync-languages.mjs` re-exports it for compatibility |
| Haystack normalization | `.filter(Boolean).join(' ').toLowerCase()` in 8 route servers | `searchText()` in `src/lib/search-text.ts` |

## 6. Architectural changes

- Shared, single-responsibility helpers were preferred over new layers; no
  abstraction was added for the list pages beyond one pure function.
- The localization registry module remains the single place for locale
  normalization and Crowdin export counting, now covering both sync scripts.
- No public route, URL, API, schema or data contract changed.

## 7. Why no directory moves

- `data/` already separates source, translated, secondary, reference, assets and
  generated output; `data/normalized` is the only generated area and is ignored.
- `scripts/` is grouped by domain (`crowdin`, `localization`, `assets`,
  `operations`) with no overlapping responsibilities.
- `src/lib` has one file per concern (format, i18n, languages, pagination,
  attribute/enum display, navigation) plus `components/` and `server/`.
- Moving files would break 70+ documentation links and import paths for no
  measurable gain.
