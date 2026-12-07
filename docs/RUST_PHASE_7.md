# Rust migration Phase 7 — localization layering and gap analysis

Status: complete and read-only (2026-12-07). No translation was generated,
overwritten, or removed. The TypeScript i18n display path remains authoritative.

## Scope completed

1. Added `zeroera localization audit`.
   - Parses the Chinese TextMap, the Crowdin VI XLIFF, secondary VI/EN item
     translations, the legacy VI TextMap, the item catalog, and Hero names.
   - Reimplements the documented VI precedence:
     Crowdin → secondary text → exact Crowdin reuse → legacy TextMap → exact
     legacy reuse.
   - Applies only the two documented canonical-name corrections:
     `Lưu Phong → Liufeng` and `Yongzhou → Oday`.
   - Recomputes the EN layer: Hero `NameEng`, then secondary EN text.
   - Reports XLIFF context keys, whitespace-only keys, duplicate keys,
     conflicts, source mismatches, ambiguous text mappings, and usable/missing
     coverage.
   - Counts direct item translations and story records without Vietnamese when
     the existing normalized story projection is available.
2. Added an oracle comparison.
   - When `data/normalized/localization.json` exists, the audit compares its
     counts with the TypeScript output.
   - A mismatch is reported as a warning with the differing paths; it is not
     normalized away.
3. Added `contracts/v1/localization-audit.schema.json` without changing the v1
   envelope or existing operation contracts.
4. Added `npm run rust:localization-audit`.

## Evidence

Commands run from the repository root:

```sh
cargo fmt --manifest-path tools/zeroera/Cargo.toml -- --check
cargo clippy --manifest-path tools/zeroera/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path tools/zeroera/Cargo.toml --no-fail-fast
npm run rust:localization-audit
```

Results:

```text
cargo fmt --check                  passed
cargo clippy --all-targets -D warnings
                                   passed
cargo test                         26 unit + 16 contract tests passed, 0 failed
```

Localization audit:

```text
zh TextMap keys:                   10,396
unique trimmed keys:               10,392
keys changed by trimming:          5
XLIFF units:                       13,229
matched TextMap keys:              10,391
context keys:                      2,590
whitespace-only keys:              1
duplicate keys / extra units:      4 / 4
conflicting keys:                  4
target equals source:              12,042
source mismatches:                 4
VI usable keys:                    10,237 / 10,396
VI missing keys:                   159
  Crowdin:                         1,164
  secondary text:                  669
  exact Crowdin reuse:             203
  legacy VI TextMap:               8,201
canonical-name corrections:        60
  Lưu Phong → Liufeng:             52
  Yongzhou → Oday:                 8
direct item translations:          382
EN keys:                           858
  Hero name:                       22
  secondary:                       836
story records:                     1,214
story records without VI:          528
oracle mismatches:                 0
errors / warnings:                 0 / 0
```

The 528 story gap is read from the existing TypeScript story projection. The
VI/EN layering counts above are independently recomputed from the source files
and match `data/normalized/localization.json` exactly.

## What was not done

- No translation was created, edited, or machine-generated.
- No story records, search documents, or domain entities were produced
  independently by Rust.
- No TypeScript page, loader, or admin path consumes the Rust audit.
- No XLIFF approval workflow or translation-memory write path was added.
- No source or normalized translation file was modified.

## Next gate

1. Add a TypeScript-facing operation runner for already-verified Rust outputs,
   with explicit timeouts, structured errors, and TypeScript fallback.
2. Keep Rust outside the request path until the integrated outputs are
   semantically identical.
3. Preserve the current UI, data, assets, and workflows during integration.
