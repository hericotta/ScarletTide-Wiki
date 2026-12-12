# Documentation reconciliation

Date: 2026-12-07

This note records which documentation claims were reconciled with verified
current outputs and which UI claims remain deliberately deferred.

## Reconciled

| Location | Before | Current |
| --- | --- | --- |
| `README.md` VI coverage | 2,036 of 10,391 matched keys | 10,237 of 10,396 TextMap keys |
| `README.md` VI corrections | 12 occurrences | 60 occurrences (52 + 8) |
| `README.md` story gap | 1,154 records | 528 records |
| `netlify.toml` Node version | 22 | 24 |

The localization numbers come from `npm run rust:localization-audit`, which
matches `data/normalized/localization.json`. The story gap is read from the
existing TypeScript story projection. Node 24 matches the current local
runtime, `@types/node` 24, the Dockerfiles, and `docs/DEPLOYMENT.md`.

## Deliberately deferred UI claims

These values are still stale in the working tree:

- Home and admin display `0` verified media.
- Home displays a `428 slots registered` hint.
- Admin says media is placeholder-only with no verified mapping.

They are not changed in this pass because:

1. The relevant Svelte and i18n files already contain substantial uncommitted
   user work. A number-only patch would be entangled with that work.
2. The UI direction is pending the separate Nanoka reference analysis. Changing
   labels, denominators, and layout before that analysis risks another redesign.
3. The verified asset count is 36 delivered files (35 mapped splash assets plus
   the favicon), while the meaning of the old `428` denominator is unverified.
   Replacing only the numerator would create a misleading ratio.

The current verified asset evidence is in `static/data/assets/asset-manifest.json`,
`data/assets/asset-validation-report.json`, and `docs/ASSET_R2_PIPELINE.md`.

## Historical or pending documents

- `docs/PHASE_0_AUDIT.md` is a historical audit snapshot, not current
  architecture authority.
- `docs/UI_ENGINEERING_AUDIT.md` still needs reconciliation with the Nanoka
  reference analysis.
- `PROGRESS.md` contains uncommitted application-phase notes that are preserved
  separately from the Rust phase commits.

No source data, normalized data, or asset was modified for this reconciliation.
