#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
ROOT=$(cd -- "$SCRIPT_DIR/.." && pwd)
RUNTIME_DIR=${ZEROERA_RUNTIME_DIR:-"$ROOT/.runtime"}
APP_HOST=127.0.0.1
APP_PORT=${ZEROERA_APP_PORT:-3000}
BUILD_DIR="$ROOT/build"
ENV_FILE="$ROOT/.env"

APP_PID_FILE="$RUNTIME_DIR/app.pid"
SUPERVISOR_PID_FILE="$RUNTIME_DIR/supervisor.pid"
TUNNEL_PID_FILE="$RUNTIME_DIR/cloudflared.pid"
STOP_FILE="$RUNTIME_DIR/stop"
URL_FILE="$RUNTIME_DIR/public-url"
WAKE_FILE="$RUNTIME_DIR/wake-lock"
APP_LOG="$RUNTIME_DIR/app.log"
SUPERVISOR_LOG="$RUNTIME_DIR/supervisor.log"
TUNNEL_LOG="$RUNTIME_DIR/cloudflared.log"

mkdir -p "$RUNTIME_DIR"
chmod 700 "$RUNTIME_DIR"

log() {
  printf '[zeroera-host] %s\n' "$*" >&2
}

die() {
  log "ERROR: $*"
  exit 1
}

usage() {
  cat >&2 <<'EOF'
Usage: scripts/zeroera-local-hosting.sh COMMAND

Local application:
  start              Start the supervised production server on 127.0.0.1
  stop               Stop the supervised server
  restart            Restart the supervised server
  status             Show process, URL, and health status
  health             Check local HTTP and the public URL when available
  logs [app|tunnel|supervisor]
                     Show the last 100 log lines

Secure tunnel:
  tunnel-start       Start a Cloudflare Quick Tunnel
  tunnel-stop        Stop the Cloudflare tunnel
  url                Print the current public URL

Combined:
  up                 Start the server, verify it, then start the tunnel
  down               Stop the tunnel and the server, then release the wake lock

The server always binds to 127.0.0.1. The tunnel is outbound-only and does not
require router port forwarding.
EOF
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

port_in_use() {
  if curl -sS --max-time 1 "http://$APP_HOST:$APP_PORT/" >/dev/null 2>&1; then
    return 0
  fi
  if command -v netstat >/dev/null 2>&1; then
    netstat -ltn 2>/dev/null | awk '{print $4}' | grep -qE "[:.]$APP_PORT$" && return 0
  fi
  return 1
}

require_build() {
  [ -f "$BUILD_DIR/index.js" ] || die "Production build missing. Run: npm run build"
}

require_auth() {
  [ -f "$ENV_FILE" ] || die "Missing .env. Run: node scripts/setup-local-admin-auth.mjs"
  if ! node --env-file="$ENV_FILE" -e "const h=process.env.ADMIN_PASSWORD_HASH||''; const s=process.env.ADMIN_SESSION_SECRET||''; process.exit(h.startsWith('scrypt') && Buffer.byteLength(s)>=32 ? 0 : 1)"; then
    die "Admin authentication is not configured. Run: node scripts/setup-local-admin-auth.mjs"
  fi
}

acquire_wake_lock() {
  if [ ! -f "$WAKE_FILE" ] && command -v termux-wake-lock >/dev/null 2>&1; then
    if termux-wake-lock >/dev/null 2>&1; then
      : > "$WAKE_FILE"
      log "Termux wake lock acquired"
    fi
  fi
}

release_wake_lock() {
  if [ -f "$WAKE_FILE" ] && command -v termux-wake-unlock >/dev/null 2>&1; then
    termux-wake-unlock >/dev/null 2>&1 || true
    rm -f "$WAKE_FILE"
    log "Termux wake lock released"
  fi
}

maybe_release_wake_lock() {
  if ! pid_running "$APP_PID_FILE" && ! pid_running "$SUPERVISOR_PID_FILE" && ! pid_running "$TUNNEL_PID_FILE"; then
    release_wake_lock
  fi
}

app_health() {
  curl -fsS --max-time 3 "http://$APP_HOST:$APP_PORT/" >/dev/null 2>&1
}

start_app() {
  require_build
  require_auth
  if pid_running "$SUPERVISOR_PID_FILE"; then
    log "Server supervisor is already running (pid $(read_pid "$SUPERVISOR_PID_FILE"))"
    return 0
  fi
  if port_in_use; then
    die "Port $APP_PORT is already in use by another process"
  fi

  rm -f "$STOP_FILE"
  : > "$APP_LOG"
  : > "$SUPERVISOR_LOG"
  nohup setsid bash "$0" __supervise >>"$SUPERVISOR_LOG" 2>&1 &
  printf '%s\n' "$!" > "$SUPERVISOR_PID_FILE"
  acquire_wake_lock

  for _ in $(seq 1 30); do
    if app_health; then
      log "Server healthy at http://$APP_HOST:$APP_PORT/"
      return 0
    fi
    sleep 1
  done

  log "Server did not become healthy; recent log:"
  tail -n 40 "$APP_LOG" >&2 || true
  stop_app || true
  die "Server failed to start"
}

stop_app() {
  touch "$STOP_FILE"

  if pid_running "$APP_PID_FILE"; then
    local pid
    pid=$(read_pid "$APP_PID_FILE")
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

  rm -f "$APP_PID_FILE" "$SUPERVISOR_PID_FILE"
  maybe_release_wake_lock
  log "Server stopped"
}

restart_app() {
  stop_app
  rm -f "$STOP_FILE"
  start_app
}

start_tunnel() {
  command -v cloudflared >/dev/null 2>&1 || die "cloudflared is not installed"
  if pid_running "$TUNNEL_PID_FILE"; then
    log "Tunnel is already running (pid $(read_pid "$TUNNEL_PID_FILE"))"
    [ -f "$URL_FILE" ] && log "Public URL: $(cat "$URL_FILE")"
    return 0
  fi
  app_health || die "Local server is not healthy. Start it first with: $0 start"

  : > "$TUNNEL_LOG"
  nohup setsid cloudflared tunnel --url "http://$APP_HOST:$APP_PORT" --no-autoupdate >>"$TUNNEL_LOG" 2>&1 &
  printf '%s\n' "$!" > "$TUNNEL_PID_FILE"
  acquire_wake_lock

  local url=''
  for _ in $(seq 1 45); do
    url=$(grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' "$TUNNEL_LOG" 2>/dev/null | head -n 1 || true)
    [ -n "$url" ] && break
    if ! pid_running "$TUNNEL_PID_FILE"; then
      tail -n 40 "$TUNNEL_LOG" >&2 || true
      die "cloudflared exited before publishing a URL"
    fi
    sleep 1
  done

  if [ -z "$url" ]; then
    tail -n 40 "$TUNNEL_LOG" >&2 || true
    stop_tunnel || true
    die "Timed out waiting for a Cloudflare Quick Tunnel URL"
  fi

  printf '%s\n' "$url" > "$URL_FILE"
  log "Public HTTPS URL: $url"

  local ready=false
  for _ in $(seq 1 60); do
    local code
    code=$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' "$url/" 2>/dev/null || true)
    if [ "$code" = "200" ]; then
      ready=true
      break
    fi
    sleep 1
  done
  if [ "$ready" = true ]; then
    log "Public HTTPS endpoint is reachable"
  else
    log "WARNING: public hostname is not reachable yet; DNS may still be propagating"
  fi
  log "Quick Tunnel URLs change when the tunnel restarts"
}

stop_tunnel() {
  if pid_running "$TUNNEL_PID_FILE"; then
    local pid
    pid=$(read_pid "$TUNNEL_PID_FILE")
    kill -TERM "$pid" 2>/dev/null || true
    for _ in $(seq 1 10); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 1
    done
    kill -KILL "$pid" 2>/dev/null || true
  fi
  rm -f "$TUNNEL_PID_FILE" "$URL_FILE"
  maybe_release_wake_lock
  log "Tunnel stopped"
}

public_url() {
  [ -f "$URL_FILE" ] || return 1
  cat "$URL_FILE"
}

health() {
  if app_health; then
    printf 'local:  ok http://%s:%s/\n' "$APP_HOST" "$APP_PORT"
  else
    printf 'local:  FAIL http://%s:%s/\n' "$APP_HOST" "$APP_PORT"
  fi

  if public_url >/dev/null; then
    local url
    url=$(public_url)
    local status
    status=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$url/" 2>/dev/null || true)
    printf 'public: %s %s/ (HTTPS)\n' "${status:-FAIL}" "$url"
  else
    printf 'public: no active tunnel URL\n'
  fi
}

status() {
  if pid_running "$APP_PID_FILE"; then
    printf 'app:        running pid %s\n' "$(read_pid "$APP_PID_FILE")"
  else
    printf 'app:        stopped\n'
  fi
  if pid_running "$SUPERVISOR_PID_FILE"; then
    printf 'supervisor: running pid %s\n' "$(read_pid "$SUPERVISOR_PID_FILE")"
  else
    printf 'supervisor: stopped\n'
  fi
  if pid_running "$TUNNEL_PID_FILE"; then
    printf 'tunnel:     running pid %s\n' "$(read_pid "$TUNNEL_PID_FILE")"
  else
    printf 'tunnel:     stopped\n'
  fi
  printf 'port:       %s:%s\n' "$APP_HOST" "$APP_PORT"
  printf 'url:        %s\n' "$(public_url 2>/dev/null || printf 'none')"
  printf 'auth:       %s\n' "$(require_auth >/dev/null 2>&1 && printf configured || printf NOT-CONFIGURED)"
  printf 'health:     %s\n' "$(app_health && printf ok || printf fail)"
}

logs() {
  local which=${1:-app}
  case "$which" in
    app) tail -n 100 "$APP_LOG" 2>/dev/null || true ;;
    tunnel) tail -n 100 "$TUNNEL_LOG" 2>/dev/null || true ;;
    supervisor) tail -n 100 "$SUPERVISOR_LOG" 2>/dev/null || true ;;
    *) die "Unknown log: $which (use app, tunnel, or supervisor)" ;;
  esac
}

__supervise() {
  trap 'touch "$STOP_FILE"; if [ -n "${child:-}" ]; then kill -TERM "$child" 2>/dev/null || true; fi; exit 0' TERM INT

  export HOST=$APP_HOST
  export PORT=$APP_PORT
  export NODE_ENV=production
  export PROTOCOL_HEADER=x-forwarded-proto
  export HOST_HEADER=host
  export ADDRESS_HEADER=CF-Connecting-IP
  export BODY_SIZE_LIMIT=8M
  export SHUTDOWN_TIMEOUT=30

  local attempt=0
  local child=''
  while [ ! -f "$STOP_FILE" ]; do
    if port_in_use; then
      log "Port $APP_PORT is occupied; waiting"
      sleep 5
      continue
    fi

    log "Starting node production server"
    node --env-file="$ENV_FILE" "$BUILD_DIR" >>"$APP_LOG" 2>&1 &
    child=$!
    printf '%s\n' "$child" > "$APP_PID_FILE"

    set +e
    wait "$child"
    local code=$?
    set -e
    child=''
    rm -f "$APP_PID_FILE"

    [ -f "$STOP_FILE" ] && break
    attempt=$((attempt + 1))
    local delay=$((attempt < 5 ? attempt * 2 : 10))
    log "Server exited with code $code; restarting in ${delay}s"
    sleep "$delay"
  done

  rm -f "$SUPERVISOR_PID_FILE"
}

case "${1:-}" in
  start) start_app ;;
  stop) stop_app ;;
  restart) restart_app ;;
  status) status ;;
  health) health ;;
  logs) logs "${2:-app}" ;;
  tunnel-start) start_tunnel ;;
  tunnel-stop) stop_tunnel ;;
  url) public_url || die "No active tunnel URL" ;;
  up)
    start_app
    start_tunnel
    ;;
  down)
    stop_tunnel || true
    stop_app
    release_wake_lock
    ;;
  __supervise) __supervise ;;
  *)
    usage
    exit 2
    ;;
esac
