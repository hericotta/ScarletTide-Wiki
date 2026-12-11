# Rust migration Phase 6 — asset inventory and metadata validation

Status: complete and read-only (2026-12-07). No original or project asset was
overwritten, deleted, or renamed.

## Scope completed

1. Added `zeroera assets inventory`.
   - Recursively inventories `static` files with SHA-256 and byte sizes.
   - Inspects PNG/APNG container structure: signature, chunk bounds and CRC-32,
     IHDR dimensions, color type/transparency, acTL frame and loop metadata,
     fcTL durations, IEND presence, and trailing bytes.
   - Inspects WebP/animated WebP container structure: RIFF size, chunk bounds,
     VP8X canvas and flags, ANIM loop count, ANMF frame count and durations, and
     alpha metadata.
   - Inspects SVG root presence and width/height or `viewBox` dimensions.
   - Emits MIME type by extension and per-asset status/problems.
2. Added optional asset-manifest validation.
   - Checks every manifest path exists, hashes and byte sizes match, paths are
     unique, and the declared total matches the entry count.
   - Reports static assets absent from the manifest.
3. Added optional original-source validation with `--source`.
   - Requires `--manifest`.
   - Checks the original source file exists and matches the manifest source
     hash and byte size.
   - Reports source files not referenced by the manifest without deleting or
     moving them.
   - `--manifest` and `--source` are resolved relative to `--root` unless
     absolute.
4. Added `contracts/v1/assets-inventory.schema.json` without changing the v1
   envelope or existing operation contracts.
5. Added `npm run rust:assets-inventory`.

## Evidence

Commands run from the repository root:

```sh
cargo fmt --manifest-path tools/zeroera/Cargo.toml -- --check
cargo clippy --manifest-path tools/zeroera/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path tools/zeroera/Cargo.toml --no-fail-fast
npm run rust:assets-inventory
```

Results:

```text
cargo fmt --check                  passed
cargo clippy --all-targets -D warnings
                                   passed
cargo test                         25 unit + 15 contract tests passed, 0 failed
```

Project asset inventory with `static/data/assets/asset-manifest.json`:

```text
operation: assets.inventory
status: ok
exitCode: 0
files: 36
bytes: 129,866,341
images: 36
animations: 16
vectors: 1
infinite animations: 16
total frames: 1,768
invalid: 0
manifest entries: 36
manifest missing paths: 0
manifest hash mismatches: 0
manifest unlisted assets: 0
manifest total mismatches: 0
source checked: 0 (no --source supplied)
errors: 0
warnings: 0
```

All 16 animations report more than one frame, `loopCount: 0` (infinite), and
alpha metadata. Every manifest entry resolves to an existing project asset with
a matching hash and byte size. The 36 assets comprise 35 splash files and the
favicon SVG.

The optional `--source` path was not run against the 294.8 MiB original
directory in this verification pass. The source comparison is implemented and
covered by a temporary fixture test; it is read-only.

## What was not done

- No pixels are decoded. Container and metadata integrity are checked; visual
  decode remains covered by the existing TypeScript/ffmpeg workflow.
- No derivatives were generated, no animation was re-encoded, and no asset was
  repaired.
- No broken asset references in application code were rewritten.
- No MIME type or path was changed.
- No original source asset was copied, moved, renamed, or deleted.
- No TypeScript route or loader consumes the Rust inventory.
- The existing `npm run assets:validate` workflow remains active.

## Next gate

1. Add read-only localization layering and gap analysis.
2. Preserve source precedence and provenance: Crowdin, secondary, exact reuse,
   legacy, English, then Chinese display fallback.
3. Never silently machine-translate missing text.
