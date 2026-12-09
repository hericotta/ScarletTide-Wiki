# Localization Inventory and Coverage — Verified Snapshot

**Status: PASS (SCOPED).** The API figures come from a real Crowdin API registry read. The XLIFF and repository exports are committed snapshots, not a new live full export. Counts from different sources are compared, not merged.

## Evidence inputs

| Input | Role | SHA-256 |
|-------|------|---------|
| `data/localization/languages.json` | API-verified project/language registry, read at `2026-12-09T14:34:04.975Z` | `3336ca9bc5e698f69f289c0557ca18948227e83253b7cfc474d70b553daa3f0a` |
| `data/source/Thủy Triều Đỏ_ ZeroERA_vi.xliff` | Vietnamese source/target snapshot, six files | `0c8d9e0258869423e3d026616f33a20d6e6feb92a320319bb47e773c496a3aef` |
| `data/source/StringCn_zh-Hans.textmap.json` | Source TextMap | `917b8a021a8de696d8d601b337ca663364df331b4c9f2debca015db96fecd0a2` |
| `data/localization/intelligence/coverage.json` | Generated reconciliation record | — |

Generated at `2026-12-09T22:17:23.840Z` by `scripts/localization/build-intelligence.mjs`.

## API language coverage

Project `950551` (`sca-tid-zeroera`): source `zh-CN`, 217,388 words and 13,229 phrases.

| Language | Progress | Words translated | Phrases translated | Approved phrases |
|----------|---------:|-----------------:|-------------------:|-----------------:|
| en | 59% | 130,293 | 12,916 | 12,916 |
| vi | 14% | 30,887 | 1,370 | 1,370 |
| de, fr, id, it, ja, ko, pt-PT, ru, th | 0% | 0 | 0 | 0 |

`translationProgress` and `approvalProgress` are equal for en and vi in this registry snapshot. That is a Crowdin progress field, not proof of translation quality; the retranslation inventory contains 13 live-confirmed defects in approved Vietnamese translations.

## XLIFF inventory

| File | Units | Translated | Final | Needs translation | Approved attribute |
|------|------:|-----------:|------:|------------------:|-------------------:|
| `StringCn_zh-Hans.textmap.json` | 10,396 | 1,196 | 17 | 9,183 | 17 |
| `SdUnit.json` | 1,645 | 25 | 0 | 1,620 | 0 |
| `SubCard.json` | 649 | 68 | 0 | 581 | 0 |
| `Buff.json` | 64 | 64 | 0 | 0 | 0 |
| `ShipCabinSpot.json` | 395 | 0 | 0 | 395 | 0 |
| `LetterTemplate.json` | 80 | 0 | 0 | 80 | 0 |
| **Total** | **13,229** | **1,353** | **17** | **11,859** | **17** |

Key facts:

- The 1,370 translated/final segments match the API's 1,370 translated Vietnamese phrases exactly.
- All 11,859 untranslated units contain the Chinese source text in `<target>` in this export. They are excluded from the corpus by state.
- The XLIFF `approved="yes"` attribute is present on only 17 textmap units. It is **not** the approval source of truth. String `101` is `translated` in the XLIFF with no `approved` attribute, yet the live API has approval `1125` for translation `105`. API approval-resource existence is authoritative.
- `SdUnit`, `SubCard` and `Buff` account for 157 translated game-table segments. `ShipCabinSpot` and `LetterTemplate` have none.

## Cross-checks

| Check | Expected | Observed | Status |
|-------|---------:|---------:|--------|
| XLIFF vi textmap translated segments vs repository vi textmap non-empty values | 1,213 | 1,213 | **PASS** |
| XLIFF vi total translated segments vs API translated phrases | 1,370 | 1,370 | **PASS** |
| XLIFF vi game-table translated segments vs repository vi game-table non-empty values | 157 | 83 | **MISMATCH** |

The game-table mismatch is retained, not reconciled. The committed repository export appears pruned or older than the XLIFF. The XLIFF corpus is used for intelligence; the export count is not used as a substitute for the XLIFF or a live API read.

## Repository exports

| Directory | TextMap non-empty | Game-table non-empty | Duplicate of |
|-----------|------------------:|---------------------:|--------------|
| `data/crowdin/en` | 10,098 | 459 | `en-US` |
| `data/crowdin/en-US` | 10,098 | 459 | `en` |
| `data/crowdin/vi` | 1,213 | 83 | `vi-VN` |
| `data/crowdin/vi-VN` | 1,213 | 83 | `vi` |

`en`/`en-US` are byte-identical, and `vi`/`vi-VN` are byte-identical. The source TextMap has 10,396 keys; the English export has 10,098 non-empty TextMap values. Exports omit untranslated/empty values, so these are not live progress denominators.

## Candidate coverage

Snapshot candidate selection from `StringCn_zh-Hans.textmap.json` units whose XLIFF state is `needs-translation`:

| Step | Count |
|------|------:|
| TextMap units | 10,396 |
| Needs translation | 9,183 |
| Already translated/final | 1,213 |
| Excluded internal/debug/non-Han/length/multiline | 519 |
| Eligible after filters | 8,664 |
| Selected for the stratified snapshot | 200 |
| Short-label / medium / long / placeholder buckets | 50 / 50 / 50 / 50 |
| Pilot-ready (placeholder-free, source length 8–60) | 20 |

Two strings were live-verified as untranslated with no approvals:

| String | Key | Source | Read run |
|--------|-----|--------|----------|
| `1087` | `Clothes` | `衣服` | `48418278480` |
| `953` | `CabinLine.Text.5001010` | `约好了就要准时！拉钩的事，我都记着呢~` | `48418637378` |

String `953` is the preferred pilot candidate because it is a complete dialogue line, not a single label. It has no placeholders and no approval resource. Candidate status is still snapshot-derived; verify again immediately before any write.

## Coverage conclusions

1. Only English and Vietnamese have meaningful translation volume. Nine targets are at 0%.
2. Vietnamese has 1,370 translated phrases, of which 1,213 are TextMap and 157 are game-table segments.
3. 11,859 units remain untranslated; the TextMap alone has 9,183.
4. The repository exports cannot be used as a coverage denominator; the XLIFF and API counts must be reported separately.
5. Approval progress is not quality. The retranslation inventory records 13 approved defects confirmed through live reads.

## Reproduction

```bash
node scripts/localization/build-intelligence.mjs
node scripts/localization/build-intelligence.mjs --check
node --test tests/localization-intelligence.test.mjs
```

See `data/localization/intelligence/coverage.json` for the full machine-readable record and `docs/localization/retranslation/vi-retranslation-inventory.md` for the quality findings.
