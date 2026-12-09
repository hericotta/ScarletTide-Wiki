# Vietnamese Retranslation Inventory — Live-Confirmed Approved Defects

**Quality status for listed strings: FAIL.**
**Evidence status: PASS.** Every row below was re-read from the live Crowdin API.
**Correction status: NOT TESTED / OWNER ACTION REQUIRED.** No translation was edited, uploaded, rejected or re-approved by this work.

## Why this inventory exists

The project has 1,370 approved Vietnamese phrases. Approval is a workflow record, not a correctness proof. This audit compared the committed XLIFF source/target pairs, screened for technical defects, then re-read each suspicious string from the live API.

**13 live-confirmed defective translations are currently approved in Crowdin.** Eight of them are critical enough that the current text must not be reused. Two strings contain target text that belongs to a completely different source string.

Existing approved translations were not modified. Corrections must go through a revision/candidate layer, the three ZeroERA QA layers, and human review before any approval write.

## Method

1. Build the parallel corpus from `data/source/Thủy Triều Đỏ_ ZeroERA_vi.xliff`; keep only `translated`/`final` targets.
2. Screen for placeholder mismatches, digit mismatches, punctuation-only targets, Han characters in target, and source-equal targets.
3. For every defect candidate, dispatch a read-only `operation=read` against project `950551`, language `vi`.
4. Record the live source, translation id/text, approval id(s) and workflow run.
5. Confirm approval by the existence of an active approval resource, not by a status field.

The API read operation lists translations and approvals for one string. An approval resource's existence is authoritative; the approval payload has no `approvalStatus` field.

## Live-confirmed defects

All rows have at least one active approval resource. Severity uses the ZeroERA rubric; a critical failure overrides any numeric score.

| # | String / key | Defect | Current approved target (excerpt) | Translation / approval | Read run | Severity |
|---|--------------|--------|-----------------------------------|------------------------|----------|----------|
| 1 | `15117` / `"UI.SDeck.AxeLine"` | Target belongs to a different string. Source is a battle cry (`感受战栗吧！`); target is an enemy list with a 150-damage attack. | `Hài Ảnh Miêu (Đòn Nện Mạnh gây 150 sát thương...), Sứa Vuốt Hung, Bạch Tuộc.` | `27557` / `2479` | `48419049377` | Critical |
| 2 | `15545` / `"UI.SDeck.Desc.Laimont"` | Target belongs to a different string. Source is a passive heal description; target describes enemy waves. | `Cua Đỏ Viêm Diễm, Người Lửa xuất hiện theo từng đợt đông.` | `27409` / `2401` | `48419143283` | Critical |
| 3 | `833` / `"CabinLine.Text.3004007"` | Numeric error: source says 63%, target says 62%. | `Đang sạc... Dung lượng pin còn 62%...` | `837` / `1751` | `48419212703` | Major |
| 4 | `15575` / `"UI.SDeck.Desc.Serval7"` | Placeholders `{0}`, `{1}`, `{2}` replaced by literal values; the range and damage values are also swapped. | `...triển khai 0 giây... gây 2 sát thương... phạm vi 1 ô...` | `1177` / `2151` | `48419299971` | Critical |
| 5 | `299` / `"BlueprintDes.30023"` | Chinese source prefix concatenated with the Vietnamese translation. | `可制作装备：高级雾霭假面。蓝图可反复使用Có thể chế tạo...` | `305` / `1309` | `48419393127` | Critical |
| 6 | `1123` / `CookLevelUpgrade_Des` | Placeholder `{0}` lost; UI displays literal `0`. | `Mở khóa công thức nấu ăn ... cấp 0` | `27969` / `149` | `48419779423` | Critical |
| 7 | `1345` / `CraftLevelUpgrade_Des` | Placeholder `{0}` lost; target also says cooking recipe (`công thức nấu ăn`) for a crafting recipe (`制造配方`). | `Mở khóa công thức nấu ăn ... cấp 0` | `27971` / `151` | `48419849516` | Critical |
| 8 | `1535` / `CropLevelUpgrade_Des` | Placeholder `{0}` lost; spelling error `trônf` instead of `trồng`. | `Mở khóa giống cây trônf ... cấp 0` | `27973` / `153` | `48419945686` | Critical |
| 9 | `1775` / `DesRTW-5_Attack_1` | Range error: source `11码`; target `1s`. Cooldown `2s` is preserved. | `...trong phạm vi 1s ... CD: 2s.` | `1151` / `1915` | `48420037121` | Major |
| 10 | `1815` / `DesRydon_Ultimate_2` | Lookback duration error: source 5 seconds; target 3 seconds. Later 5-second ticks are preserved. | `...trong 3 giây vừa qua...` | `967` / `2057` | `48420124833` | Major |
| 11 | `1817` / `DesRydon_Ultimate_3` | Same 5-second lookback changed to 3 seconds. | `...trong 3 giây vừa qua...` | `969` / `2059` | `48420190625` | Major |
| 12 | `1889` / `DesSeverin_Ultimate_4` | Damage error: source 150%; target 125%. | `...Sát Thương Phép bằng 125% Tấn Công...` | `27881` / `2683` | `48420250208` | Major |
| 13 | `145` / `"AvgSummary.3002bb"` | Catastrophic truncation: a 76-character source has a target of only `：`. | `：` | `47` / `5` | `48420335527` | Critical |

## Correction directions (not approved translations)

These are revision instructions, not final Vietnamese text. Each correction must be drafted, checked, and reviewed before approval.

| # | Correction direction |
|---|----------------------|
| 1 | Discard the current target; retranslate from `感受战栗吧！`. Do not reuse the enemy-list text. |
| 2 | Discard the current target; retranslate the passive heal description. Restore the 1-second, 3×3, 10-HP mechanics. |
| 3 | Replace `62%` with `63%`; retain the rest only after review. |
| 4 | Restore `{0}`, `{1}` and `{2}` in the correct semantic positions. Do not hardcode values. Source order: deploy delay `{0}`, adjacent cells `{1}`, damage per enemy `{2}`. |
| 5 | Remove the Chinese prefix. Keep the Vietnamese translation and preserve the intended line break. |
| 6 | Replace literal `0` with `{0}`; preserve the `<sprite ...>` tag. |
| 7 | Replace literal `0` with `{0}`; change the recipe term from cooking to crafting after terminology review. |
| 8 | Replace literal `0` with `{0}`; fix `trônf` → `trồng`; review whether the crop term should be `giống cây trồng` or a seed-specific term. |
| 9 | Restore the range as `11m` (consistent with other target strings that render 码 as `m`) and keep `CD: 2s`. |
| 10 | Change `3 giây` to `5 giây`; preserve the later 5-second tick text. |
| 11 | Change `3 giây` to `5 giây`; preserve the later 5-second tick text. |
| 12 | Change `125%` to `150%`; verify all other percentages in the same description. |
| 13 | Retranslate the full 76-character summary. The current `：` is unusable. |

## ZeroERA QA application

Protocol: semantic 30, mechanical 25, naturalness 20, terminology 15, technical 10; `<80` reject, `80–89` revise, `90–94` review, `95–100` high quality; critical failures override the score.

Application here:

- **Critical failures (8):** 1, 2, 4, 5, 6, 7, 8, 13. These are semantic or technical failures that override any score and require rejection/retranslation, not cosmetic editing.
- **Major failures (5):** 3, 9, 10, 11, 12. These are numeric/mechanical defects and require revision.
- **Numeric scores not assigned:** semantic and naturalness dimensions require independent native review. Assigning precise scores now would fabricate precision. The critical/major classification is sufficient to gate the work.
- **Three layers:** semantic comparison and technical checks were performed against source and live API. Linguistic naturalness and full terminology review remain pending a native reviewer.

## Other observations, not counted as confirmed defects

| Observation | Count | Treatment |
|-------------|------:|-----------|
| Target contains Han characters | 20 | 16 `CV.*` names are likely intentional display names; two `.Comment` fields are internal; `BlueprintDes.30023` is confirmed above; `MaterialDes.265006` (`AXE汐痕`) needs review. |
| Target equals source | 183 | Mostly internal fields (numeric 98, `DataName` 15, `DescKey` 9, `Kind` 9, IDs/icons/effects/conditions). Do not mass-edit. |
| Raw digit multiset mismatch | 35 | Includes intentional `0能量` → `Năng lượng Zero` / `Năng Lượng Số Không`, Chinese numerals, thousands grouping, and counter omission. 19 remain unexplained; 17 are outside `.Comment`. The live-confirmed numeric defects are listed above. |
| Punctuation-only target | 1 | The same string as #13. |
| Placeholder mismatch | 4 | All four are listed above (#4, #6, #7, #8). |

## No writes performed

- No Crowdin translation was uploaded, edited, deleted, disapproved or approved by this work.
- Every read above was `operation=read`, project `950551`, language `vi`.
- The 13 approved translations remain untouched in Crowdin.
- `CROWDIN_PRODUCTION_WRITES_ENABLED` was not enabled or changed.

## Owner actions

1. Authorize a correction cycle for the 13 strings, or a subset.
2. For each correction, create a revision candidate, run all three QA layers, obtain native review, then approve through the guarded pipeline.
3. Do not bulk-edit approved text or bulk-reapprove.
4. Decide the policy for `CV.*` names and the `MaterialDes.265006` mixed-script name.
5. For the separate untranslated pilot, string `953` is live-verified with no translation and no approval. Owner must provide text and authorize `full-pipeline` with `confirm=I_UNDERSTAND`.

## Acceptance

| Item | Status |
|------|--------|
| Defect evidence collected from live API | PASS — 13 strings |
| Approval resources confirmed | PASS — all 13 have an active approval |
| Translation quality of listed strings | FAIL |
| Corrections drafted as approved text | NOT TESTED — correction notes only |
| Production write executed | NOT TESTED — zero writes |
| Existing approved translations preserved | PASS — no write performed |
| Owner authorization for corrections | OWNER ACTION REQUIRED |
