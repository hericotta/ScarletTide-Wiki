# Crowdin translation workspace

- `file-map.json` maps ZeroERA source files to their Crowdin project paths and to
  the local translation path used by the Crowdin CLI.
- `data/localization/languages.json` is the public language registry. It is
  generated from the Crowdin API by `scripts/crowdin/sync-languages.mjs` and
  refreshed by the scheduled workflow. It is the only source of language codes,
  native names, locale mappings, and enabled/disabled state. Never edit it by
  hand and never replace it with a hardcoded array.
- `<locale>/` directories contain approved translations downloaded by the
  GitHub Actions workflow. Crowdin writes them using `%locale%`, so a language
  can appear as `en-US` or `vi-VN`; the registry records which directory is
  authoritative. Legacy `en/` and `vi/` directories remain readable.
- `sync-status.json` is written only when a validated translation branch is
  pushed. It derives its language list from the registry.
- A language removed or disabled in Crowdin disappears from the registry and
  therefore from the selector. Its old files are **archived, not deleted**:
  removing translation history requires an explicit, separate decision.
- No Crowdin token or GitHub token belongs in this directory.
