# Cleanup report

Date: 2026-12-11
Branch: `refactor/repository-optimization`

## 1. Files deleted

**None.** No tracked file met the deletion bar (unreferenced at runtime,
documented, reproducible or restorable).

| Path | Type | Reason | Evidence | Recoverable | Impact |
| --- | --- | --- | --- | --- | --- |
| — | — | No file qualified | — | Git history | None |

Dead **code** removed inside files (not whole files):

| Location | Removed | Evidence |
| --- | --- | --- |
| `src/lib/components/LanguageSelector.svelte` | `progressBarHtml()`, `loading`, `error` | no reference in the component or elsewhere; real progress bars replaced the string helper |
| `scripts/localization/audit-sync.mjs` | `sha256File()` (and its now-unused `crypto` import), duplicated `countUsableStrings`/`collapse`/`commonIdField` | no caller; the shared helper is imported instead |

## 2. Files quarantined

None. Nothing was moved to quarantine because nothing was proven unused at the
file level. The six unmounted design-system components are kept with an explicit
OPTIONAL classification (see `REPOSITORY_AUDIT.md` F-06) rather than quarantined:
active design docs still reference them and they total 12 KB.

## 3. Duplicate content (SHA-256)

Checksum scan of all 746 tracked files: **14 duplicate groups, 1.05 MB** of
repeated content.

| Group | Copies | Size each | Decision |
| --- | ---: | ---: | --- |
| `data/crowdin/{en,en-US}` (6 files) | 2 | ≤714 KB | Keep: `en` is the documented legacy fallback directory |
| `data/crowdin/{vi,vi-VN}` (6 files) | 2 | ≤205 KB | Keep: same compatibility promise |
| `static/assets/skills/108/skill-skill-*.png` = `skills/109/skill-ultimate-*.png` | 2 | 17 KB | Keep: two skills legitimately share one icon; paths are semantic |
| Five empty game tables (`Activity`, `Blueprint`, `EquipLevelUP`, `SkinVoice`, `VoiceFestival`) | 5 | 0 B | Keep: immutable source inventory entries |

Total possible saving if the legacy directories were dropped: **~1 MB (0.3%)**
at the cost of the documented fallback behaviour. Not worth the compatibility
risk.

## 4. Regenerable artifacts (ignored, left in place)

These are not tracked and are rebuilt on demand; they were not deleted because
they are the local working state (and the server may be running from them):

| Directory | Size | Regenerate with |
| --- | ---: | --- |
| `.runtime/` | 255 MB | recreated by hosting/agent scripts |
| `build/` | 125-273 MB | `npm run build` |
| `.svelte-kit/` | 129 MB | `npm run build` / `check` |
| `node_modules/` | 93 MB | `npm ci` |
| `data/normalized/` | 19.8 MB | `npm run data:build` |
| `.netlify/` | 3.1 MB | Netlify CLI |

Disk reclaimable on this machine if desired: ~500 MB, with no repository impact.

## 5. Untracked user files

`data/assets/r2-import-download.json`, `r2-import-report.json`,
`r2-import-report.md` were present before this task and are left untouched.

## 6. Size recovered

- Repository content: **0 bytes** (no tracked file deleted).
- Code: **-51 net lines** in the first two commits (194 deletions vs 143
  insertions across the branch, including tests and docs).
- No capability, data or compatibility was traded for size.
