# Vietnamese Style Profile — Observation Layer

**Status: PASS (SCOPED).** This profile describes the committed XLIFF snapshot. It is not a live full-corpus read, not a glossary, and not approval evidence.

## Scope and provenance

| Item | Value |
|------|-------|
| Generator | `scripts/localization/build-intelligence.mjs` |
| Generated at | `2026-12-09T22:17:23.840Z` |
| XLIFF | `data/source/Thủy Triều Đỏ_ ZeroERA_vi.xliff` |
| XLIFF SHA-256 | `0c8d9e0258869423e3d026616f33a20d6e6feb92a320319bb47e773c496a3aef` |
| Source TextMap SHA-256 | `917b8a021a8de696d8d601b337ca663364df331b4c9f2debca015db96fecd0a2` |
| Language registry SHA-256 | `3336ca9bc5e698f69f289c0557ca18948227e83253b7cfc474d70b553daa3f0a` |
| Corpus | `data/localization/intelligence/vi-corpus.json` |
| Metrics | `data/localization/intelligence/vi-style-metrics.json` |
| Terminology observations | `data/localization/intelligence/vi-terminology-observations.json` |

The XLIFF contains 13,229 units in six files. The corpus keeps only units whose target state is `translated` or `final`: **1,370 segments** (1,353 translated, 17 final). The 11,859 `needs-translation` units are excluded. In this export those units carry the Chinese source in `<target>`, so target emptiness cannot be used as an untranslated signal.

Corpus by file:

| XLIFF file | Units | Translated | Final | Untranslated |
|------------|------:|-----------:|------:|-------------:|
| `StringCn_zh-Hans.textmap.json` | 10,396 | 1,196 | 17 | 9,183 |
| `SdUnit.json` | 1,645 | 25 | 0 | 1,620 |
| `SubCard.json` | 649 | 68 | 0 | 581 |
| `Buff.json` | 64 | 64 | 0 | 0 |
| `ShipCabinSpot.json` | 395 | 0 | 0 | 395 |
| `LetterTemplate.json` | 80 | 0 | 0 | 80 |
| **Total** | **13,229** | **1,353** | **17** | **11,859** |

## Length and expansion

| Set | Segments | Source mean / median / p90 | Target mean / median / p90 | Aggregate length ratio |
|-----|---------:|---------------------------:|---------------------------:|-----------------------:|
| All corpus segments | 1,370 | 29.82 / 8 / 60 | 107.22 / 22 / 222 | 3.596 |
| Prose subset | 1,172 | 29.42 / 7 / 63 | 111.28 / 28 / 250 | 3.782 |

The prose subset excludes segments whose target equals the source and internal fields (`Comment`, `ID`, `Icon`, `DataName`, `Effect`, `Cond`, `RereLevel`). The aggregate ratio is inflated by short Chinese UI labels and a small number of long outliers (maximum source 5,448 characters; maximum target 18,855 characters). Treat **3.6–3.8×** as a review signal for layout risk, not as a translation rule.

## Address terms observed

Counts are occurrences and the number of segments containing the term, over the 1,370-segment corpus.

| Term | Occurrences | Segments |
|------|------------:|---------:|
| cậu | 84 | 12 |
| anh | 80 | 16 |
| mình | 40 | 19 |
| bạn | 26 | 20 |
| họ | 20 | 12 |
| chúng ta | 14 | 8 |
| chúng tôi | 11 | 6 |
| quản lý | 11 | 6 |
| cô | 4 | 3 |
| chỉ huy | 2 | 2 |
| em | 2 | 2 |
| hắn | 2 | 1 |
| ngươi | 2 | 2 |
| ông | 2 | 2 |

This is a mixed address system, not a single convention. `cậu` and `anh` dominate raw occurrences, while `bạn` and `mình` appear across more segments. The corpus does not contain enough evidence to assign a pronoun per speaker/relationship. Character voice and relationship guidance must be reviewed explicitly rather than inferred from frequency.

## Recurring terminology observations

Capitalized multi-word phrases with at least two occurrences:

| Phrase | Occurrences |
|--------|------------:|
| Tấn Công | 157 |
| Người Dẫn Lối | 69 |
| Sát Thương Vật Lý | 57 |
| Tuyệt Kỹ | 42 |
| Sát Thương Phép | 40 |
| Phòng Ngự | 36 |
| Anh Hùng Điện Lam | 18 |
| Hài Ảnh Miêu | 18 |
| Trúng Độc | 16 |
| Tiếp Tế | 15 |
| Thiêu Đốt | 13 |
| Màn Sương U Ám | 12 |

Frequency indicates a repeated rendering, not an approved term. `Anh Hùng Điện Lam` appears in story text as a title and should not be treated as a combat term without review. `Người Dẫn Lối` is the dominant rendering for the player/guide role.

Frequent word pairs (all targets, lowercase tokens):

| Pair | Count |
|------|------:|
| sát thương | 274 |
| tấn công | 224 |
| kẻ địch | 186 |
| có thể | 151 |
| gây sát | 115 |
| phạm vi | 110 |
| trong phạm | 104 |
| toàn bộ | 92 |
| đồng minh | 87 |
| mục tiêu | 84 |
| bản vẽ | 81 |
| sau khi | 75 |
| người dẫn | 71 |
| dẫn lối | 70 |
| thời gian | 67 |

The dominant `sát thương` / `tấn công` / `kẻ địch` cluster is consistent with combat-description text. It is a style and glossary input, not a correctness proof.

### Key families

| Family prefix | Segments | Examples |
|---------------|---------:|----------|
| `UI` | 133 | interface text |
| `CabinLine` | 100 | character cabin dialogue |
| `EquipName` | 76 | equipment names |
| `HeroTalentName` | 67 | hero talent names |
| `MonsterSkillName` | 45 | monster skill names |
| `BlueprintDes` | 39 | blueprint descriptions |
| `Blueprintname` | 39 | blueprint names |
| `BreakSting` | 39 | break/sting text |
| `Buildings` | 29 | building names/descriptions |
| `Monstername` | 29 | monster names |

Exact examples per family are in `vi-terminology-observations.json`.

## Punctuation and formatting

Target final-character distribution over 1,370 segments:

| Ending | Count | Share |
|--------|------:|------:|
| none | 891 | 65.0% |
| `.` | 392 | 28.6% |
| `!` | 29 | 2.1% |
| `)` | 24 | 1.8% |
| `?` | 20 | 1.5% |
| `…` | 11 | 0.8% |
| `"` | 1 | 0.1% |
| `”` | 2 | 0.1% |

Bracket balance in targets: `(` 174 / `)` 174; `“` 144 / `”` 144; `【` 2 / `】` 2. No full-width Chinese parentheses `（` `）` appear in the corpus targets. Plain ASCII quotes appear 40 times, while curly quotes appear 144 times per side; the corpus is not internally consistent and should not be treated as a punctuation standard.

Short UI labels usually omit terminal punctuation; dialogue and descriptions usually end with `.`, `!`, `?` or `…`. Preserve source punctuation intent rather than applying a blanket rule.

## Technical quality signals

These are screening findings. `vi-retranslation-inventory.md` classifies the live-confirmed defects.

| Signal | Count | Notes |
|--------|------:|-------|
| Placeholder multiset mismatch | 4 | `{0}` lost in three upgrade descriptions; `{0}`/`{1}`/`{2}` lost and values swapped in `UI.SDeck.Desc.Serval7` |
| Raw digit multiset mismatch | 35 | Includes intentional number-word renderings, Chinese numerals, thousands grouping, and real errors |
| Unexplained digit mismatch | 19 | 17 outside `.Comment` fields after explanation rules |
| Punctuation-only target | 1 | `AvgSummary.3002bb` target is only `：` |
| Target contains Han characters | 20 | 16 `CV.*` names, two `.Comment` fields, `BlueprintDes.30023`, `MaterialDes.265006` |
| Target equals source | 183 | Mostly internal fields: numeric 98, `DataName` 15, `DescKey` 9, `Kind` 9, IDs/icons/effects/conditions |

The 183 source-equal segments must not be mass-edited. They are dominated by internal identifiers and configuration values. The 20 Han-in-target segments are a review list, not an automatic defect list; `CV.*` entries may be intentional display names.

## Style guidance candidates (not approved)

1. Prefer the observed combat terms `Sát Thương Vật Lý`, `Sát Thương Phép`, `Tấn Công`, `Tuyệt Kỹ`, `Người Dẫn Lối`, subject to glossary review.
2. Reserve layout space for roughly 3.6–3.8× expansion on prose and short labels; verify in the actual UI.
3. Do not infer a single pronoun system. Require speaker/relationship guidance per character.
4. Preserve placeholders exactly; never replace `{0}`/`{1}`/`{2}` with literal values.
5. Avoid Chinese characters in target text unless a name is explicitly do-not-translate.
6. Do not treat the frequency tables as approved terminology. They are inputs to review.

## Reproduction

```bash
node scripts/localization/build-intelligence.mjs
node scripts/localization/build-intelligence.mjs --check
node --test tests/localization-intelligence.test.mjs
```

`--check` regenerates in memory and fails if the committed JSON has drifted from the inputs. Approval state is not inferred from the XLIFF `approved` attribute; the API approval resource is the approval record.
