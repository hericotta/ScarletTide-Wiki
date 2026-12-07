#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
ROOT=$(cd -- "$SCRIPT_DIR/.." && pwd)
RUNTIME_DIR=${ZEROERA_RUNTIME_DIR:-"$ROOT/.runtime"}
APP_HOST=127.0.0.1
APP_PORT=${ZEROERA_APP_PORT:-3000}

RESERVATION_FILE="$RUNTIME_DIR/zrok-reservation.json"
SHARE_PID_FILE="$RUNTIME_DIR/zrok.pid"
SUPERVISOR_PID_FILE="$RUNTIME_DIR/zrok-supervisor.pid"
STOP_FILE="$RUNTIME_DIR/zrok-stop"
URL_FILE="$RUNTIME_DIR/zrok-url"
LOG_FILE="$RUNTIME_DIR/zrok.log"
SUPERVISOR_LOG="$RUNTIME_DIR/zrok-supervisor.log"
RESTARTS_FILE="$RUNTIME_DIR/zrok-restarts"
LAST_RESTART_FILE="$RUNTIME_DIR/last-zrok-restart"
LAST_SUCCESS_FILE="$RUNTIME_DIR/zrok-health-last-success"

mkdir -p "$RUNTIME_DIR"
chmod 700 "$RUNTIME_DIR"

log() {
  printf '[zeroera-zrok] %s\n' "$*" >&2
}

die() {
  log "ERROR: $*"
  exit 1
}

now_iso() {
  date -u +%Y-%m-%dT%H:%M:%SZ
}

pid_running() {
  local file=$1
  [ -f "$file" ] || return 1
  local pid
  pid=$(cat "$file" 2>/dev/null || true)
  case "$pid" in
    '' | *[!0-9]*) return 1 ;;
  esac
  if kill -0 "$pid" 2>/dev/null; then
    return 0
  fi
  rm -f "$file"
  return 1
}

read_pid() {
  cat "$1"
}

pid_json() {
  if pid_running "$1"; then read_pid "$1"; else printf 'null'; fi
}

counter() {
  local value
  value=$(cat "$1" 2>/dev/null || true)
  case "$value" in
    '' | *[!0-9]*) printf '0' ;;
    *) printf '%s' "$value" ;;
  esac
}

increment_counter() {
  local file=$1
  local value
  value=$(counter "$file")
  printf '%s\n' "$((value + 1))" > "$file"
}

rotate_log() {
  local file=$1
  [ -f "$file" ] || return 0
  local size
  size=$(stat -c %s "$file" 2>/dev/null || printf '0')
  if [ "$size" -gt 5242880 ]; then
    mv "$file" "$file.$(date -u +%Y%m%dT%H%M%SZ)"
  fi
}

app_health() {
  curl -fsS --max-time 3 "http://$APP_HOST:$APP_PORT/" >/dev/null 2>&1
}

reserved_endpoint() {
  [ -f "$RESERVATION_FILE" ] || return 1
  jq -r '.frontend_endpoints[0] // empty' "$RESERVATION_FILE" 2>/dev/null
}

zrok_public_health() {
  local url
  url=$(reserved_endpoint) || return 1
  [ -n "$url" ] || return 1
  curl -fsS --max-time 10 "$url/" >/dev/null 2>&1
}

require_reservation() {
  [ -f "$RESERVATION_FILE" ] || die "No reservation file: $RESERVATION_FILE"
  local endpoint
  endpoint=$(reserved_endpoint) || true
  [ -n "$endpoint" ] || die "Reservation has no frontend endpoint"
}

start() {
  require_reservation
  local endpoint
  endpoint=$(reserved_endpoint)
  printf '%s\n' "$endpoint" > "$URL_FILE"

  if pid_running "$SUPERVISOR_PID_FILE"; then
    if pid_running "$SHARE_PID_FILE" && zrok_public_health; then
      log "zrok supervisor is already running (pid $(read_pid "$SUPERVISOR_PID_FILE"))"
      log "Public URL: $endpoint"
      return 0
    fi
    log "zrok supervisor is running but the share is unhealthy; restarting it"
    stop
  fi

  app_health || die "Local SvelteKit server is not healthy at http://$APP_HOST:$APP_PORT/"

  rm -f "$STOP_FILE"
  rotate_log "$LOG_FILE"
  rotate_log "$SUPERVISOR_LOG"
  nohup setsid bash "$0" __supervise >>"$SUPERVISOR_LOG" 2>&1 &
  printf '%s\n' "$!" > "$SUPERVISOR_PID_FILE"

  for _ in $(seq 1 90); do
    if zrok_public_health; then
      now_iso > "$LAST_SUCCESS_FILE"
      log "Public HTTPS URL is healthy: $endpoint"
      return 0
    fi
    if ! pid_running "$SUPERVISOR_PID_FILE"; then
      die "zrok supervisor exited before the share became healthy"
    fi
    sleep 1
  done

  stop || true
  die "Timed out waiting for zrok public health"
}

stop() {
  touch "$STOP_FILE"

  if pid_running "$SHARE_PID_FILE"; then
    local pid
    pid=$(read_pid "$SHARE_PID_FILE")
    kill -TERM "$pid" 2>/dev/null || true
    for _ in $(seq 1 15); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 1
    done
    kill -KILL "$pid" 2>/dev/null || true
  fi

  if pid_running "$SUPERVISOR_PID_FILE"; then
    local pid
    pid=$(read_pid "$SUPERVISOR_PID_FILE")
    kill -TERM "$pid" 2>/dev/null || true
    for _ in $(seq 1 10); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 1
    done
    kill -KILL "$pid" 2>/dev/null || true
  fi

  rm -f "$SHARE_PID_FILE" "$SUPERVISOR_PID_FILE"
  log "zrok share stopped"
}

status_json() {
  local running=false
  local supervisor_running=false
  local healthy=false
  if pid_running "$SHARE_PID_FILE"; then running=true; fi
  if pid_running "$SUPERVISOR_PID_FILE"; then supervisor_running=true; fi
  if zrok_public_health; then healthy=true; fi
  local endpoint
  endpoint=$(reserved_endpoint 2>/dev/null || true)

  jq -n \
    --arg timestamp "$(now_iso)" \
    --argjson running "$running" \
    --argjson supervisorRunning "$supervisor_running" \
    --argjson healthy "$healthy" \
    --argjson pid "$(pid_json "$SHARE_PID_FILE")" \
    --argjson supervisorPid "$(pid_json "$SUPERVISOR_PID_FILE")" \
    --arg endpoint "$endpoint" \
    --argjson restarts "$(counter "$RESTARTS_FILE")" \
    --arg lastRestart "$(cat "$LAST_RESTART_FILE" 2>/dev/null || true)" \
    --arg lastSuccess "$(cat "$LAST_SUCCESS_FILE" 2>/dev/null || true)" \
    'def nonempty: if . == "" then null else . end;
     {
       timestamp: $timestamp,
       running: $running,
       supervisorRunning: $supervisorRunning,
       pid: $pid,
       supervisorPid: $supervisorPid,
       publicUrl: ($endpoint | nonempty),
       healthy: $healthy,
       restarts: $restarts,
       lastRestart: ($lastRestart | nonempty),
       lastHealthSuccess: ($lastSuccess | nonempty)
     }'
}

status() {
  local mode=${1:-json}
  local data
  data=$(status_json)
  if [ "$mode" = "--human" ] || [ "$mode" = "human" ]; then
    printf '%s\n' "$data" | jq -r '"zrok:       \(if .running then "running" else "stopped" end) pid=\(.pid // "-") supervisor=\(.supervisorPid // "-") healthy=\(.healthy)\nurl:        \(.publicUrl // "none")\nrestarts:   \(.restarts) last=\(.lastRestart // "none")\nlast ok:    \(.lastHealthSuccess // "none")"'
  else
    printf '%s\n' "$data"
  fi
}

health() {
  local endpoint
  endpoint=$(reserved_endpoint 2>/dev/null || true)
  if [ -z "$endpoint" ]; then
    printf 'zrok: no reservation\n'
    return 1
  fi
  printf 'reserved: %s\n' "$endpoint"
  if zrok_public_health; then
    now_iso > "$LAST_SUCCESS_FILE"
    printf 'public:   ok (HTTPS)\n'
  else
    printf 'public:   FAIL\n'
    return 1
  fi
}

logs() {
  local which=${1:-share}
  case "$which" in
    share) tail -n 100 "$LOG_FILE" 2>/dev/null || true ;;
    supervisor) tail -n 100 "$SUPERVISOR_LOG" 2>/dev/null || true ;;
    *) die "Unknown log: $which (use share or supervisor)" ;;
  esac
}

__supervise() {
  trap 'touch "$STOP_FILE"; if [ -n "${child:-}" ]; then kill -TERM "$child" 2>/dev/null || true; fi; exit 0' TERM INT

  local attempt=0
  local child=''
  while [ ! -f "$STOP_FILE" ]; do
    local token endpoint
    token=$(jq -r '.token // empty' "$RESERVATION_FILE" 2>/dev/null || true)
    endpoint=$(reserved_endpoint 2>/dev/null || true)
    if [ -z "$token" ] || [ -z "$endpoint" ]; then
      log "Reservation is incomplete; retrying in 30s"
      sleep 30
      continue
    fi
    printf '%s\n' "$endpoint" > "$URL_FILE"

    log "Starting zrok share"
    local started
    started=$(date +%s)
    zrok share reserved "$token" --headless >>"$LOG_FILE" 2>&1 &
    child=$!
    unset token
    printf '%s\n' "$child" > "$SHARE_PID_FILE"

    local failures=0
    while kill -0 "$child" 2>/dev/null; do
      sleep 30
      kill -0 "$child" 2>/dev/null || break
      if zrok_public_health; then
        failures=0
        now_iso > "$LAST_SUCCESS_FILE"
      else
        failures=$((failures + 1))
        log "Public health failed ($failures/3)"
        if [ "$failures" -ge 3 ]; then
          log "zrok unhealthy for 90s; terminating it for a supervised restart"
          kill -TERM "$child" 2>/dev/null || true
          break
        fi
      fi
    done

    set +e
    wait "$child"
    local code=$?
    set -e
    child=''
    rm -f "$SHARE_PID_FILE"

    [ -f "$STOP_FILE" ] && break
    local runtime=$(( $(date +%s) - started ))
    if [ "$runtime" -ge 120 ]; then
      attempt=0
    fi
    attempt=$((attempt + 1))
    increment_counter "$RESTARTS_FILE"
    now_iso > "$LAST_RESTART_FILE"
    local delay=$((attempt < 6 ? attempt * 5 : 60))
    log "zrok exited with code $code after ${runtime}s; restarting in ${delay}s"
    sleep "$delay"
  done

  rm -f "$SUPERVISOR_PID_FILE"
}

case "${1:-}" in
  start) start ;;
  stop) stop ;;
  restart)
    stop
    rm -f "$STOP_FILE"
    start
    ;;
  status) status "${2:-json}" ;;
  health) health ;;
  url) reserved_endpoint || die "No reservation endpoint" ;;
  logs) logs "${2:-share}" ;;
  __supervise) __supervise ;;
  *)
    cat >&2 <<'EOF'
Usage: scripts/zeroera-zrok-tunnel.sh COMMAND

Commands:
  start              Start the supervised zrok Reserved Share
  stop               Stop the share and supervisor
  restart            Restart the share and supervisor
  status [--human]   Structured or human status
  health             Check the fixed public HTTPS endpoint
  url                Print the reserved public URL
  logs [share|supervisor]
                     Show the last 100 log lines
EOF
    exit 2
    ;;
esac
