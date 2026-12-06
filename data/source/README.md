# Immutable source inputs

These files are copied byte-for-byte from `/sdcard/Download` and are read-only.

| File | Role |
|---|---|
| `ScarletTide-ZeroEra-GameTables.zip` | Canonical 156 game tables |
| `game-tables/` | Exact extraction of the ZIP, used by the build |
| `StringCn_zh-Hans.textmap.json` | Canonical Simplified Chinese text |
| `ZeroERA_Items_Original_zh-Hans.json` | Authoritative Chinese item catalog (separate dataset) |
| `Thủy Triều Đỏ_ ZeroERA_vi.xliff` | Partial Vietnamese translation source |

`data/reference/ZEROERA_CLOUDFLARE_PAGES_DIST_v30.zip` is a UI/reference artifact, not a data authority.

Do not edit these files. `scripts/build-data.mjs` verifies `SHA256SUMS` before generating `data/normalized/`.
