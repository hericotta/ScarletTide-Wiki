# Continuous Localization Synchronization Architecture

Audit date: 2026-12-11 (branch `feat/dynamic-language-availability-20261211`, base `bad0a3b`).

## Existing components (reconciled, not duplicated)

| Component | Path | Role | Verified |
| --- | --- | --- | --- |
| Crowdin project config | `crowdin.yml`, `data/crowdin/file-map.json` | project 950551, source `zh-CN`, 6 file mappings | read-only API read 2026-12-10 |
| Language registry sync | `scripts/crowdin/sync-languages.mjs` + `scripts/localization/language-registry.mjs` | pulls locales/coverage from Crowdin into `data/localization/languages.json` | existing tests `tests/language-registry.test.mjs` |
| Translation validation | `scripts/crowdin/validate-translations.mjs`, `tests/crowdin-validation.test.mjs` | keys, placeholders, markup, UTF-8, secrets | existing tests |
| GitHub workflow | `.github/workflows/crowdin-sync.yml` | cron `7,37 * * * *`, `workflow_dispatch` (dry-run default, real sync input), protected environment | workflow file inspected; run history not re-verified here |
| Schedule watchdog recovery | `scripts/operations/crowdin-schedule-watchdog.mjs` (#38) | bounded auto-dispatch recovery when GitHub schedule misses | merged on main |
| Local sync supervisor | `scripts/localization-sync-agent.sh` | single instance (pid/stop/status files), poll interval `ZEROERA_SYNC_INTERVAL` default 300s | script inspected; runtime status absent in this worktree |
| Termux supervisor/boot | `scripts/operations/zeroera-supervisor.sh`, `termux-boot-zeroera.sh` | keeps watcher/zrok/app alive, idempotent recovery | used in this environment repeatedly |
| Deployment | production watcher on `origin/main` | build + candidate health + atomic swap | verified in earlier cycles |

## Implemented in this change (frontend layer)

- **Evidence-based eligibility** (`src/lib/language-availability.ts`): a locale is selectable only if enabled, its locale id is structurally valid, its catalog is present and it has at least one usable non-empty translation. The stored `selectable` flag is a legacy fallback only when usable counts are absent - it is never trusted over the evidence.
- **Coverage** uses the Crowdin source phrase total as the single denominator; the selector shows a subtle `locale · N% · Updating` hint for selectable-but-partial locales (`language.updating` in vi/en/zh).
- **Operational status report** (`scripts/localization/status-report.mjs` → `docs/localization/operational-status.md`): per-locale coverage/eligibility and global health that never reports HEALTHY from a live process alone (no agent status ⇒ DEGRADED; stale registry ⇒ STALE; agent failure ⇒ FAILED). Fields without a data source are `UNKNOWN`.

## Not implemented / not verified (honest gaps)

- **24/7 operation is NOT claimed.** Continuous operation depends on the GitHub workflow + Termux supervisor; neither was verified end-to-end in this session, and the environment has repeatedly lost background processes.
- **Crowdin writeback** (upload/edit/approval) is not implemented here: the current workflow supports a real-sync dispatch behind a protected environment, and any approval write remains owner-authorized.
- **Webhook trigger** is not configured (no evidence of a secured webhook endpoint).
- **Autonomous translation generation** runs through the separate localization agent (`scripts/localization-sync-agent.sh` + candidate pipeline), not through this frontend change.
- Last failed sync, queue depth and retry counters are `UNKNOWN` without an agent status file.
