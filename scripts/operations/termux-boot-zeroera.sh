#!/data/data/com.termux/files/usr/bin/bash
# ZeroERA production boot entrypoint for Termux:Boot.
# Install by copying this file to ~/.termux/boot/00-zeroera (chmod +x).
# Idempotent: safe to run repeatedly; the unified supervisor refuses duplicates.
set -u

export HOME="${HOME:-/data/data/com.termux/files/home}"
export ZEROERA_PRODUCTION_ROOT="${ZEROERA_PRODUCTION_ROOT:-$HOME/ScarletTide-Wiki}"
export ZEROERA_ENV_FILE="${ZEROERA_ENV_FILE:-$ZEROERA_PRODUCTION_ROOT/.env}"
export ZEROERA_DATA_DIR="${ZEROERA_DATA_DIR:-$ZEROERA_PRODUCTION_ROOT/data/normalized}"

# Keep the device awake while starting/monitoring production services.
if command -v termux-wake-lock >/dev/null 2>&1; then
  termux-wake-lock >/dev/null 2>&1 || true
fi

# The deploy worktree may not exist on a fresh boot volume; prefer an existing
# clean checkout, otherwise fall back to the production root itself.
SUPERVISOR="$ZEROERA_PRODUCTION_ROOT/scripts/operations/zeroera-supervisor.sh"
if [ ! -x "$SUPERVISOR" ] && [ -x "$HOME/.zeroera-production-deploy/scripts/operations/zeroera-supervisor.sh" ]; then
  SUPERVISOR="$HOME/.zeroera-production-deploy/scripts/operations/zeroera-supervisor.sh"
fi

if [ -x "$SUPERVISOR" ]; then
  bash "$SUPERVISOR" start >>"$ZEROERA_PRODUCTION_ROOT/.runtime/production/zeroera-boot.log" 2>&1 || true
  bash "$SUPERVISOR" recover >>"$ZEROERA_PRODUCTION_ROOT/.runtime/production/zeroera-boot.log" 2>&1 || true
  bash "$SUPERVISOR" status >>"$ZEROERA_PRODUCTION_ROOT/.runtime/production/zeroera-boot.log" 2>&1 || true
fi
