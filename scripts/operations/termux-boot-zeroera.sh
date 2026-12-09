#!/data/data/com.termux/files/usr/bin/bash
# ZeroERA production boot entrypoint for Termux:Boot.
# Install by copying this file to ~/.termux/boot/00-zeroera (chmod +x).
# Idempotent: safe to run repeatedly; the unified supervisor refuses duplicates.
#
# Modes:
#   (no args)     start + recover + status (normal boot behaviour)
#   --preflight   validate paths/configuration and print the plan, start nothing
set -u

export HOME="${HOME:-/data/data/com.termux/files/home}"
PRODUCTION_CHECKOUT="${ZEROERA_PRODUCTION_ROOT:-$HOME/ScarletTide-Wiki}"
STATE_DIR="${ZEROERA_STATE_DIR:-$HOME/ScarletTide-Wiki/.runtime/production}"
OPS_DIR="${ZEROERA_OPS_DIR:-$HOME/ScarletTide-Wiki/data/operations}"
LOG_FILE="$STATE_DIR/zeroera-boot.log"
DRY_RUN=0
[ "${1:-}" = "--preflight" ] && DRY_RUN=1

log_line() {
  local line
  line="$(date -u +%Y-%m-%dT%H:%M:%SZ) $*"
  mkdir -p "$STATE_DIR" 2>/dev/null || true
  printf '%s\n' "$line" >>"$LOG_FILE" 2>/dev/null || printf '%s\n' "$line" >&2
  printf '%s\n' "$line"
}

# Resolve the supervisor script. Scripts in this repo are mode 600, so test
# for existence (-f), never executability (-x), and always invoke via bash.
SUPERVISOR=''
WATCHER_ROOT=''
for candidate in \
  "$HOME/.zeroera-production-deploy" \
  "$HOME/.zeroera-worktrees/prod-run" \
  "$PRODUCTION_CHECKOUT"; do
  if [ -f "$candidate/scripts/operations/zeroera-supervisor.sh" ]; then
    SUPERVISOR="$candidate/scripts/operations/zeroera-supervisor.sh"
    WATCHER_ROOT="$candidate"
    break
  fi
done

if [ -z "$SUPERVISOR" ]; then
  log_line "boot preflight FAILED: no zeroera-supervisor.sh found under deploy worktree, prod-run worktree, or production checkout"
  exit 1
fi

export ZEROERA_STATE_DIR="$STATE_DIR"
export ZEROERA_OPS_DIR="$OPS_DIR"
export ZEROERA_WATCHER_ROOT="$WATCHER_ROOT"
export ZEROERA_ENV_FILE="${ZEROERA_ENV_FILE:-$HOME/ScarletTide-Wiki/.env}"
export ZEROERA_DATA_DIR="${ZEROERA_DATA_DIR:-$HOME/ScarletTide-Wiki/data/normalized}"

if [ "$DRY_RUN" = "1" ]; then
  missing=0
  for check in "$SUPERVISOR" "$STATE_DIR/supervisor.sh" "$STATE_DIR/zrok-public-supervisor.sh" "$ZEROERA_ENV_FILE" "$ZEROERA_DATA_DIR/meta.json"; do
    if [ -f "$check" ]; then
      printf 'ok      %s\n' "$check"
    else
      printf 'MISSING %s\n' "$check"
      missing=1
    fi
  done
  printf 'plan: wake-lock (if available) -> zeroera-supervisor start -> recover -> status\n'
  printf 'state_dir=%s watcher_root=%s\n' "$STATE_DIR" "$WATCHER_ROOT"
  exit "$missing"
fi

# Keep the device awake while starting/monitoring production services.
if command -v termux-wake-lock >/dev/null 2>&1; then
  termux-wake-lock >/dev/null 2>&1 || true
fi

log_line "boot recovery starting supervisor=$SUPERVISOR watcher_root=$WATCHER_ROOT"
failed=0
bash "$SUPERVISOR" start >>"$LOG_FILE" 2>&1 || { log_line "boot: supervisor start failed"; failed=1; }
bash "$SUPERVISOR" recover >>"$LOG_FILE" 2>&1 || { log_line "boot: supervisor recover failed"; failed=1; }
bash "$SUPERVISOR" status >>"$LOG_FILE" 2>&1 || { log_line "boot: supervisor status failed"; failed=1; }
if [ "$failed" = "0" ]; then
  log_line "boot recovery completed"
else
  log_line "boot recovery completed WITH FAILURES (see log)"
fi
exit "$failed"
