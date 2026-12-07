# Crowdin translation workspace

- `file-map.json` maps ZeroERA source files to their Crowdin project paths.
- `en/` and `vi/` contain approved English and Vietnamese translations
  downloaded by the GitHub Actions workflow. Do not edit these files by hand.
- `sync-status.json` is written only when a validated translation PR is created.
- No Crowdin token or GitHub token belongs in this directory.

The mapping is derived from the existing `data/source` XLIFF export metadata and
must be confirmed by a Crowdin dry-run before the first real upload.
