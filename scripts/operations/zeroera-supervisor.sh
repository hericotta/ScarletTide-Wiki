#!/usr/bin/env bash
# Unified ZeroERA production supervisor (app + deploy watcher + zrok tunnel).
# It does not replace the individual supervisors; it verifies them, starts the
# missing ones, and writes a single operational health-state.json.
set -u

SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
ROOT=$(cd -- "$SCRIPT_DIR/../.." && pwd)
STATE=${ZEROERA_STATE_DIR:-"$ROOT/.runtime/production"}
OPS_STATE=${ZEROERA_OPS_DIR:-"$ROOT/data/operations"}
LOG="$STATE/zeroera-supervisor.log"
LOCK="$STATE/zeroera-supervisor.lock"
HEALTH_STATE="$OPS_STATE/health-state.json"
SUPERVISOR_PID_FILE="$STATE/zeroera-supervisor.pid"
STOP_FILE="$STATE/zeroera-supervisor-stop"
WATCHDOG_INTERVAL=${ZEROERA_WATCHDOG_INTERVAL:-60}
MAX_RESTARTS=${ZEROERA_MAX_RESTARTS:-5}
PUBLIC_URL=${PUBLIC_BASE_URL:-https://sisyphus.share.zrok.io}
LOCAL_PORT=${ZEROERA_PRODUCTION_PORT:-3001}
mkdir -p "$STATE" "$OPS_STATE"
exec 9>"$LOCK"

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
log() {
  local line
  line="$(now) $*"
  if [ "${ZEROERA_SUPERVISOR_MODE:-0}" = "1" ]; then
    printf '%s\n' "$line" >>"$LOG"
  else
    printf '%s\n' "$line" | tee -a "$LOG" >&2
  fi
}

pid_of() { cat "$1" 2>/dev/null || true; }
pid_alive() {
  local pid
  pid=$(pid_of "$1")
  case "$pid" in '' | *[!0-9]*) return 1 ;; esac
  kill -0 "$pid" 2>/dev/null
}
cmdline_of() {
  local pid
  pid=$(pid_of "$1")
  case "$pid" in '' | *[!0-9]*) printf '' ;; *)
    tr '\0' ' ' <"/proc/$pid/cmdline" 2>/dev/null || printf '' ;; esac
}
owns() {
  # owns <pidfile> <expected-substring>...
  local file=$1
  shift
  local cmd needle
  pid_alive "$file" || return 1
  cmd=$(cmdline_of "$file")
  for needle in "$@"; do
    case "$cmd" in *"$needle"*) ;; *) return 1 ;; esac
  done
  return 0
}
http_code() {
  local code
  code=$(curl -sS --max-time "${2:-8}" -o /dev/null -w '%{http_code}' "$1" 2>/dev/null) || code=000
  printf '%s' "${code:-000}"
}
http_ttfb() {
  curl -sS --max-time "${2:-20}" -o /dev/null -w '%{time_starttransfer}' "$1" 2>/dev/null || printf '0'
}

app_ok() { owns "$STATE/supervisor.pid" "supervisor.sh" || pid_alive "$STATE/supervisor.pid"; }
app_child_ok() { owns "$STATE/server.pid" "production/build"; }
watcher_ok() { owns "$STATE/watcher.pid" "production-auto-deploy.sh" || pid_alive "$STATE/watcher.pid"; }
zrok_sup_ok() { pid_alive "$STATE/zrok-supervisor.pid"; }
zrok_share_ok() { owns "$STATE/zrok-share.pid" "zrok share reserved" "sisyphus"; }

start_app() {
  app_ok && return 0
  if app_child_ok; then
    log "app child already running without supervisor; not starting a duplicate"
    return 1
  fi
  log "starting application supervisor"
  DATA_DIR="${ZEROERA_DATA_DIR:-$ROOT/data/normalized}" \
    nohup setsid bash "$STATE/supervisor.sh" >/dev/null 2>&1 9>&- &
  for _ in $(seq 1 20); do
    app_ok && app_child_ok && return 0
    sleep 1
  done
  log "application supervisor did not come up"
  return 1
}

start_watcher() {
  watcher_ok && return 0
  local watcher_root="${ZEROERA_WATCHER_ROOT:-$ROOT}"
  if [ ! -f "$watcher_root/scripts/production-auto-deploy.sh" ]; then
    log "watcher script missing: $watcher_root/scripts/production-auto-deploy.sh"
    return 1
  fi
  log "starting deployment watcher (root=$watcher_root)"
  ZEROERA_ENV_FILE="${ZEROERA_ENV_FILE:-$watcher_root/.env}" \
  ZEROERA_DATA_DIR="${ZEROERA_DATA_DIR:-$watcher_root/data/normalized}" \
    bash "$watcher_root/scripts/production-auto-deploy.sh" start >/dev/null 2>&1 9>&- || true
  for _ in $(seq 1 10); do
    watcher_ok && return 0
    sleep 1
  done
  log "deployment watcher did not come up"
  return 1
}

start_zrok() {
  zrok_sup_ok && return 0
  if zrok_share_ok; then
    log "zrok share already running without supervisor; not starting a duplicate"
    return 1
  fi
  if [ ! -f "$STATE/zrok-public-supervisor.sh" ]; then
    log "zrok supervisor script missing: $STATE/zrok-public-supervisor.sh"
    return 1
  fi
  log "starting zrok public supervisor"
  nohup setsid bash "$STATE/zrok-public-supervisor.sh" >/dev/null 2>&1 9>&- &
  for _ in $(seq 1 20); do
    zrok_sup_ok && zrok_share_ok && return 0
    sleep 1
  done
  log "zrok supervisor did not come up"
  return 1
}

stop_one() {
  local kind=$1 file=$2 pid
  pid=$(pid_of "$file")
  case "$pid" in '' | *[!0-9]*) return 0 ;; esac
  kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
  for _ in $(seq 1 10); do
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
  log "stopped $kind pid=$pid"
}

write_state() {
  local overall=$1
  local deployed remote local_code public_code local_ttfb public_ttfb registry_at sync_at
  deployed=$(cat "$STATE/deployed-sha" 2>/dev/null || true)
  remote=$(git -C "$ROOT" rev-parse origin/main 2>/dev/null || true)
  local_code=$(http_code "http://127.0.0.1:$LOCAL_PORT/")
  public_code=$(http_code "$PUBLIC_URL/" 20)
  local_ttfb=$(http_ttfb "http://127.0.0.1:$LOCAL_PORT/")
  public_ttfb=$(http_ttfb "$PUBLIC_URL/" 20)
  registry_at=$(jq -r '.generatedAt // empty' "$ROOT/data/localization/languages.json" 2>/dev/null || true)
  sync_at=$(jq -r '.lastSyncAt // empty' "$ROOT/data/crowdin/sync-status.json" 2>/dev/null || true)
  jq -n \
    --arg generatedAt "$(now)" \
    --arg overall "$overall" \
    --arg deployedSha "$deployed" \
    --arg originMainSha "$remote" \
    --argjson appSupervisor "$(app_ok && printf true || printf false)" \
    --argjson appChild "$(app_child_ok && printf true || printf false)" \
    --argjson watcher "$(watcher_ok && printf true || printf false)" \
    --argjson zrokSupervisor "$(zrok_sup_ok && printf true || printf false)" \
    --argjson zrokShare "$(zrok_share_ok && printf true || printf false)" \
    --arg localHttp "$local_code" \
    --arg publicHttp "$public_code" \
    --arg publicUrl "$PUBLIC_URL" \
    --arg localTtfb "$local_ttfb" \
    --arg publicTtfb "$public_ttfb" \
    --arg registryUpdatedAt "$registry_at" \
    --arg translationSyncAt "$sync_at" \
    --argjson watcherStatus "$(bash "$ROOT/scripts/production-auto-deploy.sh" status 2>/dev/null || printf '{}')" \
    '{
      schemaVersion: 1,
      generatedAt: $generatedAt,
      overall: (if $overall == "FAILED" or $overall == "RECOVERING" then $overall
        elif $localHttp != "200" then "FAILED"
        elif $appSupervisor and $appChild and $watcher and $zrokSupervisor and $zrokShare and $publicHttp == "200" then "HEALTHY"
        else "DEGRADED" end),
      git: { deployedSha: (if $deployedSha == "" then null else $deployedSha end),
             originMainSha: (if $originMainSha == "" then null else $originMainSha end) },
      services: {
        applicationSupervisor: $appSupervisor,
        applicationChild: $appChild,
        deploymentWatcher: $watcher,
        zrokSupervisor: $zrokSupervisor,
        zrokShare: $zrokShare
      },
      health: {
        localHttp: $localHttp,
        localTtfbSeconds: ($localTtfb | tonumber),
        publicHttp: $publicHttp,
        publicTtfbSeconds: ($publicTtfb | tonumber),
        publicUrl: $publicUrl
      },
      crowdin: {
        registryUpdatedAt: (if $registryUpdatedAt == "" then null else $registryUpdatedAt end),
        translationSyncAt: (if $translationSyncAt == "" then null else $translationSyncAt end)
      },
      watcher: $watcherStatus
    }' >"$HEALTH_STATE.tmp.$$" && mv "$HEALTH_STATE.tmp.$$" "$HEALTH_STATE"
}

overall_state() {
  local local_code public_code
  local_code=$(http_code "http://127.0.0.1:$LOCAL_PORT/")
  if [ "$local_code" != "200" ]; then printf 'FAILED'; return; fi
  if app_ok && app_child_ok && watcher_ok && zrok_sup_ok && zrok_share_ok; then
    public_code=$(http_code "$PUBLIC_URL/" 20)
    if [ "$public_code" = "200" ]; then printf 'HEALTHY'; else printf 'DEGRADED'; fi
  else
    printf 'DEGRADED'
  fi
}

ensure_all() {
  local failures=0
  start_app || failures=$((failures + 1))
  start_watcher || failures=$((failures + 1))
  if [ "$(http_code "http://127.0.0.1:$LOCAL_PORT/")" != "200" ]; then
    log "local application not healthy; not touching zrok yet"
    failures=$((failures + 1))
  else
    start_zrok || failures=$((failures + 1))
  fi
  return "$failures"
}

status() {
  local overall
  overall=$(overall_state)
  write_state "$overall"
  jq . "$HEALTH_STATE"
}

health() {
  local local_code public_code
  local_code=$(http_code "http://127.0.0.1:$LOCAL_PORT/")
  public_code=$(http_code "$PUBLIC_URL/" 20)
  printf 'local=%s public=%s app=%s watcher=%s zrok_sup=%s zrok_share=%s\n' \
    "$local_code" "$public_code" "$(app_ok && app_child_ok && printf ok || printf down)" \
    "$(watcher_ok && printf ok || printf down)" \
    "$(zrok_sup_ok && printf ok || printf down)" \
    "$(zrok_share_ok && printf ok || printf down)"
  [ "$local_code" = "200" ]
}

logs() {
  local which=${1:-supervisor}
  case "$which" in
    supervisor) tail -n 100 "$LOG" ;;
    app) tail -n 100 "$STATE/server.log" ;;
    zrok) tail -n 100 "$STATE/zrok-public.log" ;;
    watcher) tail -n 100 "$STATE/auto-deploy.log" ;;
    *) echo "Usage: $0 logs [supervisor|app|zrok|watcher]" >&2; return 2 ;;
  esac
}

recover() {
  local attempts=0
  while [ "$attempts" -lt "$MAX_RESTARTS" ]; do
    attempts=$((attempts + 1))
    log "recover attempt $attempts/$MAX_RESTARTS"
    if ensure_all; then
      write_state "$(overall_state)"
      log "recover succeeded"
      return 0
    fi
    sleep $((attempts * 5))
  done
  log "CRITICAL recover exhausted after $attempts attempts"
  write_state "FAILED"
  return 1
}

start_cmd() {
  if [ -f "$SUPERVISOR_PID_FILE" ]; then
    local pid
    pid=$(pid_of "$SUPERVISOR_PID_FILE")
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      log "zeroera supervisor already running pid=$pid"
      return 0
    fi
    rm -f "$SUPERVISOR_PID_FILE"
  fi
  rm -f "$STOP_FILE"
  export ZEROERA_SUPERVISOR_MODE=1
  export ZEROERA_ALLOW_AUTO_DISPATCH="${ZEROERA_ALLOW_AUTO_DISPATCH:-1}"
  nohup setsid bash "$0" run >/dev/null 2>&1 9>&- &
  for _ in $(seq 1 10); do
    [ -f "$SUPERVISOR_PID_FILE" ] && return 0
    sleep 1
  done
  log "zeroera supervisor did not start"
  return 1
}

stop_cmd() {
  touch "$STOP_FILE"
  if [ -f "$SUPERVISOR_PID_FILE" ]; then
    local pid
    pid=$(pid_of "$SUPERVISOR_PID_FILE")
    [ -n "$pid" ] && { kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true; }
  fi
  log "zeroera supervisor stop requested (app/watcher/zrok left running)"
}

restart_cmd() {
  stop_cmd
  for _ in $(seq 1 10); do
    [ ! -f "$SUPERVISOR_PID_FILE" ] && break
    sleep 1
  done
  start_cmd
}

run_cmd() {
  export ZEROERA_SUPERVISOR_MODE=1
  export ZEROERA_ALLOW_AUTO_DISPATCH="${ZEROERA_ALLOW_AUTO_DISPATCH:-1}"
  printf '%s\n' "$$" >"$SUPERVISOR_PID_FILE"
  trap 'touch "$STOP_FILE"; rm -f "$SUPERVISOR_PID_FILE"; exit 0' TERM INT
  local failures=0
  while [ ! -f "$STOP_FILE" ]; do
    if ensure_all; then
      failures=0
      write_state "$(overall_state)"
      # Bounded Crowdin schedule recovery: dispatch at most once per dedupe
      # window, only when ZEROERA_ALLOW_AUTO_DISPATCH=1 (set by start_cmd).
      if [ -f "$ROOT/scripts/operations/crowdin-schedule-watchdog.mjs" ]; then
        timeout 120 node "$ROOT/scripts/operations/crowdin-schedule-watchdog.mjs" --dispatch-if-stale >/dev/null 2>&1 \
          && log "crowdin watchdog: recent sync OK" \
          || log "crowdin watchdog: stale-sync recovery checked (see ops:watchdog)"
      fi
    else
      failures=$((failures + 1))
      log "ensure_all failed (count=$failures)"
      if [ "$failures" -ge "$MAX_RESTARTS" ]; then
        log "CRITICAL supervisor giving up after $failures consecutive failures"
        write_state "FAILED"
        break
      fi
      write_state "RECOVERING"
    fi
    for _ in $(seq 1 "$WATCHDOG_INTERVAL"); do
      [ -f "$STOP_FILE" ] && break
      sleep 1
    done
  done
  rm -f "$SUPERVISOR_PID_FILE"
}

case "${1:-}" in
  start) start_cmd ;;
  stop) stop_cmd ;;
  restart) restart_cmd ;;
  status) status ;;
  health) health ;;
  logs) logs "${2:-supervisor}" ;;
  recover) recover ;;
  run) run_cmd ;;
  *) echo "Usage: $0 {start|stop|restart|status|health|logs [supervisor|app|zrok|watcher]|recover|run}" >&2; exit 2 ;;
esac
