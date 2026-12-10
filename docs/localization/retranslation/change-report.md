# Retranslation Change Report

Changes proposed by the seed batch for strings that already have Vietnamese translations. **No Crowdin translation was modified.** All entries live in `data/localization/candidates/vi/candidates.json` with `reviewStatus: pending-human-review`.

| String id | Key | Existing approved target (excerpt) | Defect/status | Proposed decision | Candidate |
| --- | --- | --- | --- | --- | --- |
| 15117 | `UI.SDeck.AxeLine` | `Hài Ảnh Miêu (Đòn Nện Mạnh gây 150…)` | Critical: belongs to another source | replace | `Hãy run sợ đi!` |
| 299 | `BlueprintDes.30023` | `可制作装备：…Có thể chế tạo…` | Critical: Chinese prefix mixed in | replace | `Trang bị có thể chế tạo: Mặt Nạ Mù Sương Cao Cấp. Bản vẽ có thể dùng lại nhiều lần.` |
| 1775 | `DesRTW-5_Attack_1` | `…phạm vi 1s…` | Major: range 11码 → 1s | replace | `Bắn ra một mũi kim quét, tấn công kẻ địch gần nhất trong phạm vi 11m, gây Sát Thương Vật Lý bằng 50% Tấn Công. CD: 2s.` |
| 1123 | `CookLevelUpgrade_Des` | `…cấp 0` | Critical: `{0}` lost | replace | `Mở khóa công thức nấu ăn cấp {0} <sprite name=icon_personalskills_3_2>` |
| 145 | `AvgSummary.3002bb` | `：` | Critical: truncated to a colon | replace | Full narrative translation (see manifest) |
| 25381 | `Buff.json#0.Comment` | `…Tăng sát thương…` | Potential: source says ATK, target says damage | replace **after review** | `Leo tháp · Tăng công: toàn bộ đồng minh +5% Tấn Công (cả trận)` |

## Batch 2 (added)

The remaining seven confirmed defects are now covered as `corrections` in `data/localization/candidates/vi/candidates.json` (7/7 pass technical checks):

| String id | Key | Defect | Candidate summary |
| --- | --- | --- | --- |
| 833 | `CabinLine.Text.3004007` | 63% rendered as 62% | `…Pin còn 63%…` |
| 15575 | `UI.SDeck.Desc.Serval7` | placeholders {0},{1},{2} replaced by literals | placeholders restored, tile/damage order corrected |
| 1345 | `CraftLevelUpgrade_Des` | `{0}` lost; cooking vs crafting | `Mở khóa công thức chế tạo cấp {0} …` |
| 1535 | `CropLevelUpgrade_Des` | `{0}` lost; typo `trônf` | `Mở khóa giống cây trồng cấp {0} …` |
| 1815 | `DesRydon_Ultimate_2` | 5s lookback rendered 3s | 5 giây restored |
| 1817 | `DesRydon_Ultimate_3` | 5s lookback rendered 3s | 5 giây restored |
| 1889 | `DesSeverin_Ultimate_4` | 150% damage rendered 125% | 150% restored |

All 13 confirmed defects now have a proposed correction; none has been imported or approved.

## Why these changes

- Six of the rows reuse the live-confirmed defect evidence (translation/approval ids in `vi-retranslation-inventory.md`).
- Row 25381 is a *potential* semantic drift (attack vs damage), explicitly marked review-before-change rather than asserted as a defect.

## Rollback

No production state changed: deleting/ignoring the candidate files reverts everything. If a replacement is later imported and approved, rollback is the previous translation text from the inventory backup (Crowdin keeps revision history).

## Approval gate

Owner authorization + human review required before any import or approval write to Crowdin project 950551.
