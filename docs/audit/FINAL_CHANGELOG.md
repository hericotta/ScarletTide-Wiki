# Final changelog

Date: 2026-12-11
Branch: `refactor/repository-optimization`
Base: `origin/main` @ `4afb5a0` (Merge PR #66)

## 1. Safety record

- Git status and HEAD were recorded before starting.
- The repository worktree used for this task (`r2-import-pr62`) had no
  uncommitted modifications, only three untracked user reports
  (`data/assets/r2-import-*`), which were left untouched.
- A separate checkout (`~/ScarletTide-Wiki`) has 53 uncommitted user changes;
  it was **not modified**. The session was moved to the clean worktree instead.
- Work is on a dedicated branch with one commit per verified batch.

## 2. Commits

| Commit | Message | Content |
| --- | --- | --- |
| `b23c7c7` | refactor(localization): dedupe string-counting helper and remove dead code | `countUsableStrings` moved to `language-registry.mjs`; `sync-languages.mjs` re-exports it; `audit-sync.mjs` imports it and drops `sha256File`; `LanguageSelector.svelte` drops `progressBarHtml`, `loading`, `error`; audit reports regenerated |
| `88e46ae` | refactor(search): share haystack normalization across list routes | new `src/lib/search-text.ts` (`searchText`); 8 `+page.server.ts` routes use it |
| `04aafb2` | docs: point asset references at their current locations; test shared helpers | README, DOCUMENTATION_RECONCILIATION, DEPLOYMENT, contracts/README, RUST_PHASE_6 path fixes; unit tests for `countUsableStrings` and `searchText` |
| (this report) | docs(audit): add repository audit and refactor reports | `docs/audit/` (7 reports) |

Branch diff before the audit docs: **26 files changed, +143 / −194** lines.

## 3. Architectural changes

- Shared helpers are now the single implementation of Crowdin string counting
  and list-search normalization.
- No route, URL, API, schema or data contract changed.
- No dependency added or upgraded.

## 4. Breaking changes

**None.** All public routes and the locale cookie contract are unchanged
(verified by the 40-check smoke test and the locale regression pass).

## 5. Verification results

| Check | Result |
| --- | --- |
| `npm ci` from lockfile | PASS (0 vulnerabilities) |
| `npm run check` (svelte-check) | PASS: 0 errors, 0 warnings |
| `npm run build` | PASS |
| `npm test` | PASS: 175 tests, 174 pass, 0 fail, 1 skipped |
| `npm run test:e2e` | PASS: 40 checks |
| Locale regression (vi/en/zh on 6 routes) | PASS |
| `npm run data:build` / `data:validate` | PASS (2 pre-existing warnings) |
| JSON validation (272 files) | PASS |
| Rust `cargo test` | 25 pass, 1 pre-existing fail |
| `npm run rust:parity` | PASS |
| `npm audit` | 0 vulnerabilities |

## 6. Pending items (recorded, not hidden)

1. **Rust localization counter mismatch** (F-07): one Rust unit test compares
   counts against the TypeScript oracle and fails on `vi`/`en` source counts.
   Pre-existing on `main`; the read-model parity harness passes. Needs a
   dedicated change with its own review.
2. **Data warnings**: 528 story records without any Vietnamese source text;
   9 unresolved `Stage.MonsterPreview` references.
3. **Six unmounted design-system components** kept as documented OPTIONAL
   inventory (F-06).
4. **Legacy duplicate Crowdin directories** (`en`, `vi`) kept for the documented
   compatibility promise (F-05).
5. Live Crowdin export of newer translations (the API currently reports more
   translated phrases than the committed XLIFF) is a sync operation that needs
   the project workflow and its environment approval.

## 7. Rollback

Every change is isolated in three commits on one branch:

```bash
git checkout main
# or keep the branch and revert individual batches:
git revert b23c7c7 88e46ae 04aafb2
```

No history was rewritten, no force push was used and no data was deleted, so
rollback is a plain revert.
