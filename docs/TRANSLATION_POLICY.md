# Translation Policy and Implementation

**Status:** implemented in `scripts/build-data.mjs`.
**Last verified:** 2026-12-06.

## Priority

1. **Crowdin XLIFF (`Thủy Triều Đỏ_ ZeroERA_vi.xliff`) — primary.**
   - Exact normalized key match against the Chinese TextMap.
   - Target must be non-empty, different from its source, and state must be `translated` or `final`.
   - All units for a key must have a consistent target and matching source text.
   - Conflicting duplicate keys are excluded rather than guessed.

2. **Secondary sources — only where Crowdin is missing.**
   - `data/secondary/game_items_vi.json`: Vietnamese item names/descriptions.
   - `data/secondary/game_items.json`: existing English item fields, clearly labelled secondary.
   - Item-catalog fields are matched by `(id, type)` and exact Chinese source text.
   - TextMap keys can match a secondary translation by exact collapsed Chinese text.

3. **Exact existing-translation reuse.**
   - A key with no direct translation can use a translation found under another key when the Chinese source text is exactly the same and the translation is unambiguous.
   - Reuse from Crowdin is labelled `reuse-crowdin`.

4. **Original Chinese fallback.**
   - If no safe source exists, the Chinese value is retained and the UI shows a `ZH` fallback badge.
   - No machine translation, transliteration, or name-based guessing is generated.

## Provenance

`localized()` emits:

```json
{
  "key": "StageName.1001",
  "zh": "…",
  "vi": "…",
  "en": null,
  "viSource": "crowdin | secondary | reuse-crowdin",
  "enSource": "hero-name | secondary | null"
}
```

`data/normalized/localization.json` contains:

- `vi`: resolved key → Vietnamese text
- `viSources`: key → provenance source
- `secondary`: counts for secondary input processing
- `stats`: Crowdin audit data plus resolved-source counts

`/admin` exposes source counts. `LocalizedText` adds a tooltip with the translation source. Detail pages show translation provenance in the `Provenance` panel.

## Documented name corrections

Two VI display names in the secondary sources disagreed with canonical hero identifiers:

| From | To | Basis |
|---|---|---|
| `Lưu Phong` | `Liufeng` | `Hero.DataName` is `Liufeng_Data`; Crowdin story text uses Liufeng |
| `Yongzhou` | `Oday` | `Hero.DataName` is `Oday_Data`; Crowdin story text uses Oday |

The correction is applied during normalization to resolved VI text, after the
source-priority layers. Original source files are **not** modified. The applied
rules and occurrence counts are stored in `localization.json` under
`corrections`. This is a display-name correction, not a new translation.

## Crowdin API preview

The Crowdin editor URL cannot be scraped: it requires an authenticated browser
session and dynamic editor state. Instead, `/admin` can query the Crowdin API
read-only when these server variables are set:

- `CROWDIN_PROJECT_ID`
- `CROWDIN_API_TOKEN` (read access to translations)
- `CROWDIN_LANGUAGE_ID` (default `vi`)

The preview fetches project strings and language translations, matches them to
TextMap keys by identifier or unique source text, and reports changed, new,
unchanged, and ambiguous entries. It **does not write** translations. Applying
them still requires an authenticated staging/commit workflow (or Crowdin OTA /
webhook delivery), which is not implemented.

## Excluded conflicts

Four TextMap keys have conflicting Crowdin units and are not imported directly:

- `DesIgna_Attack_1`
- `DesServal_Ultimate_1`
- `NameIgna_Attack_1`
- `NameServal_Ultimate_1`

Their Chinese originals remain in the source data. No target is chosen without an approved resolution.

## Current coverage

| Layer | Keys |
|---|---:|
| Crowdin direct | 1,164 |
| Secondary source | 669 |
| Exact-text Crowdin reuse | 203 |
| **Resolved VI** | **2,036 / 10,391 matched** |

Item catalog: 382 VI names and 356 VI descriptions.

Story archive: 1,154 of 1,214 records still have no Vietnamese text in any supplied source. They remain Chinese with a fallback marker.

## Rules for future translation work

- Do not overwrite Chinese originals.
- Do not treat `needs-translation` targets that equal the source as translated.
- Do not resolve conflicts by picking one target without context.
- Do not map names by localized display names when an ID/key exists.
- Do not use machine translation without human review.
- Record the source and reviewer before adding a new translation layer.
