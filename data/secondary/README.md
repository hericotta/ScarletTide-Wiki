# Secondary translation inputs

These files are copied byte-for-byte from `/sdcard/Download` and are read-only.

| File | Role | SHA-256 |
|---|---|---|
| `game_items_vi.json` | Secondary Vietnamese item names/descriptions. Used only where Crowdin has no usable translation. | `9790efcd843da771b4b2f1cc4a5e5b4c5f9f96423e38bbfb6f3a81efb59c3131` |
| `game_items.json` | Secondary English item names/descriptions. Not an official game localization. | `558df4f7ccf9c7b5a6eedd25698c2a49c91625935e323490ffdbce1040bfd9fc` |

`SHA256SUMS` is verified by `scripts/build-data.mjs` and `scripts/validate-data.mjs`.

Priority rules:

1. Crowdin XLIFF exact-key translations are primary.
2. These files are used only when Crowdin has no safe translation.
3. Exact-text reuse from existing translations is allowed only when unambiguous.
4. Original Chinese is preserved when context is insufficient.

Do not edit these files.
