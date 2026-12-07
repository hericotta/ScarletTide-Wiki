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
TUNNEL_SUPERVISOR_PID_FILE="$RUNTIME_DIR/tunnel-supervisor.pid"
STOP_FILE="$RUNTIME_DIR/stop"
TUNNEL_STOP_FILE="$RUNTIME_DIR/tunnel-stop"
URL_FILE="$RUNTIME_DIR/public-url"
WAKE_FILE="$RUNTIME_DIR/wake-lock"
APP_LOG="$RUNTIME_DIR/app.log"
SUPERVISOR_LOG="$RUNTIME_DIR/supervisor.log"
TUNNEL_LOG="$RUNTIME_DIR/cloudflared.log"
TUNNEL_SUPERVISOR_LOG="$RUNTIME_DIR/tunnel-supervisor.log"
URL_CHANGES_LOG="$RUNTIME_DIR/url-changes.log"
HEALTH_LAST_CHECK="$RUNTIME_DIR/health-last-check"
HEALTH_LAST_SUCCESS="$RUNTIME_DIR/health-last-success"
HEALTH_LAST_FAILURE="$RUNTIME_DIR/health-last-failure"
SERVER_RESTARTS="$RUNTIME_DIR/server-restarts"
TUNNEL_RESTARTS="$RUNTIME_DIR/tunnel-restarts"
LAST_SERVER_RESTART="$RUNTIME_DIR/last-server-restart"
LAST_TUNNEL_RESTART="$RUNTIME_DIR/last-tunnel-restart"
ZROK_MODULE="$ROOT/scripts/zeroera-zrok-tunnel.sh"
ZROK_RESERVATION_FILE="$RUNTIME_DIR/zrok-reservation.json"
ZROK_URL_FILE="$RUNTIME_DIR/zrok-url"
ZROK_PID_FILE="$RUNTIME_DIR/zrok.pid"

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
  status [--human]   Emit structured JSON status (or concise human output)
  health             Check local and public HTTP, recording last success/failure
  logs [app|tunnel|supervisor|tunnel-supervisor]
                     Show the last 100 log lines

Secure tunnels:
  zrok-start         Start the supervised zrok Reserved Share (primary)
  zrok-stop          Stop the zrok share and supervisor
  tunnel-start       Start the supervised Cloudflare Quick Tunnel (fallback)
  tunnel-stop        Stop the Cloudflare tunnel and its supervisor
  url                Print the active primary public URL

Combined:
  up                 Start/recover the server, prefer zrok, fall back to Cloudflare
  recover            Alias for up; restarts only unhealthy components
  down               Stop both tunnels and server, then release the wake lock

The server always binds to 127.0.0.1. The tunnel is outbound-only and does not
require router port forwarding. Both processes have bounded restart backoff.
EOF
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
  if pid_running "$1"; then
    read_pid "$1"
  else
    printf 'null'
  fi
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
  if ! pid_running "$APP_PID_FILE" \
    && ! pid_running "$SUPERVISOR_PID_FILE" \
    && ! pid_running "$TUNNEL_PID_FILE" \
    && ! pid_running "$TUNNEL_SUPERVISOR_PID_FILE"; then
    release_wake_lock
  fi
}

app_health() {
  curl -fsS --max-time 3 "http://$APP_HOST:$APP_PORT/" >/dev/null 2>&1
}

tunnel_connections() {
  curl -sS --max-time 2 http://127.0.0.1:20241/metrics 2>/dev/null \
    | awk '/^cloudflared_tunnel_ha_connections /{print $2; exit}' || true
}

recent_errors() {
  local file=$1
  [ -f "$file" ] || return 0
  tail -n 300 "$file" 2>/dev/null \
    | grep -E ' ERR | WRN |error|failed|timeout' \
    | tail -n 5 || true
}

public_url() {
  [ -f "$URL_FILE" ] || return 1
  cat "$URL_FILE"
}

zrok_available() {
  [ -x "$ZROK_MODULE" ] && [ -f "$ZROK_RESERVATION_FILE" ]
}

zrok_url() {
  pid_running "$ZROK_PID_FILE" || return 1
  [ -s "$ZROK_URL_FILE" ] || return 1
  cat "$ZROK_URL_FILE"
}

primary_url() {
  zrok_url 2>/dev/null || public_url
}

start_app() {
  require_build
  require_auth
  if pid_running "$SUPERVISOR_PID_FILE"; then
    if app_health; then
      log "Server supervisor is already running (pid $(read_pid "$SUPERVISOR_PID_FILE"))"
      return 0
    fi
    log "Server supervisor is running but HTTP health failed; restarting the server"
    restart_app
    return 0
  fi
  if port_in_use; then
    die "Port $APP_PORT is already in use by another process"
  fi

  rm -f "$STOP_FILE"
  rotate_log "$APP_LOG"
  rotate_log "$SUPERVISOR_LOG"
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

  if pid_running "$TUNNEL_SUPERVISOR_PID_FILE"; then
    local connections
    connections=$(tunnel_connections || true)
    if pid_running "$TUNNEL_PID_FILE" \
      && [ -f "$URL_FILE" ] \
      && { [ -z "$connections" ] || [ "$connections" -gt 0 ]; }; then
      log "Tunnel supervisor is already running (pid $(read_pid "$TUNNEL_SUPERVISOR_PID_FILE"))"
      log "Public URL: $(cat "$URL_FILE")"
      return 0
    fi
    log "Tunnel supervisor is running without a healthy connector; restarting the tunnel"
    stop_tunnel
  fi

  app_health || die "Local server is not healthy. Start it first with: $0 start"

  rm -f "$TUNNEL_STOP_FILE" "$URL_FILE"
  rotate_log "$TUNNEL_LOG"
  rotate_log "$TUNNEL_SUPERVISOR_LOG"
  nohup setsid bash "$0" __tunnel_supervise >>"$TUNNEL_SUPERVISOR_LOG" 2>&1 &
  printf '%s\n' "$!" > "$TUNNEL_SUPERVISOR_PID_FILE"
  acquire_wake_lock

  local url=''
  for _ in $(seq 1 90); do
    if [ -s "$URL_FILE" ]; then
      url=$(cat "$URL_FILE")
      break
    fi
    if ! pid_running "$TUNNEL_SUPERVISOR_PID_FILE"; then
      tail -n 40 "$TUNNEL_SUPERVISOR_LOG" >&2 || true
      die "Tunnel supervisor exited before publishing a URL"
    fi
    sleep 1
  done

  if [ -z "$url" ]; then
    tail -n 40 "$TUNNEL_SUPERVISOR_LOG" >&2 || true
    stop_tunnel || true
    die "Timed out waiting for a Cloudflare Quick Tunnel URL"
  fi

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
  log "Quick Tunnel URLs change when the tunnel restarts; the current URL is in $URL_FILE"
}

stop_tunnel() {
  touch "$TUNNEL_STOP_FILE"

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

  if pid_running "$TUNNEL_SUPERVISOR_PID_FILE"; then
    local pid
    pid=$(read_pid "$TUNNEL_SUPERVISOR_PID_FILE")
    kill -TERM "$pid" 2>/dev/null || true
    for _ in $(seq 1 10); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 1
    done
    kill -KILL "$pid" 2>/dev/null || true
  fi

  rm -f "$TUNNEL_PID_FILE" "$TUNNEL_SUPERVISOR_PID_FILE" "$URL_FILE"
  maybe_release_wake_lock
  log "Tunnel stopped"
}

health() {
  local local_ok=false
  local public_ok=true
  local public_code=''
  local now
  now=$(now_iso)

  if app_health; then
    local_ok=true
    printf 'local:  ok http://%s:%s/\n' "$APP_HOST" "$APP_PORT"
  else
    printf 'local:  FAIL http://%s:%s/\n' "$APP_HOST" "$APP_PORT"
  fi

  if primary_url >/dev/null; then
    local url
    url=$(primary_url)
    public_code=$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' "$url/" 2>/dev/null || true)
    if [ "$public_code" = "200" ]; then
      printf 'public: ok %s/ (HTTPS)\n' "$url"
    else
      public_ok=false
      printf 'public: FAIL %s %s/ (HTTPS)\n' "${public_code:-no-response}" "$url"
    fi
  else
    printf 'public: no active tunnel URL\n'
  fi

  printf '%s\n' "$now" > "$HEALTH_LAST_CHECK"
  if [ "$local_ok" = true ] && [ "$public_ok" = true ]; then
    printf '%s\n' "$now" > "$HEALTH_LAST_SUCCESS"
  else
    printf '%s\n' "$now" > "$HEALTH_LAST_FAILURE"
  fi
}

status_json() {
  local app_running=false
  local app_supervisor_running=false
  local tunnel_running=false
  local tunnel_supervisor_running=false
  local app_healthy=false
  local zrok_running=false
  local zrok_supervisor_running=false
  local zrok_healthy=false
  local zrok_status='null'
  local connections
  local public
  local cloudflare_public
  local public_code=''

  if pid_running "$APP_PID_FILE"; then app_running=true; fi
  if pid_running "$SUPERVISOR_PID_FILE"; then app_supervisor_running=true; fi
  if pid_running "$TUNNEL_PID_FILE"; then tunnel_running=true; fi
  if pid_running "$TUNNEL_SUPERVISOR_PID_FILE"; then tunnel_supervisor_running=true; fi
  if app_health; then app_healthy=true; fi
  if [ -x "$ZROK_MODULE" ]; then
    zrok_status=$(bash "$ZROK_MODULE" status 2>/dev/null || printf 'null')
    if printf '%s' "$zrok_status" | jq -e '.running == true' >/dev/null 2>&1; then zrok_running=true; fi
    if printf '%s' "$zrok_status" | jq -e '.supervisorRunning == true' >/dev/null 2>&1; then zrok_supervisor_running=true; fi
    if printf '%s' "$zrok_status" | jq -e '.healthy == true' >/dev/null 2>&1; then zrok_healthy=true; fi
  fi
  connections=$(tunnel_connections || true)
  cloudflare_public=$(public_url 2>/dev/null || true)
  public=$(primary_url 2>/dev/null || true)
  if [ -n "$public" ]; then
    public_code=$(curl -sS --max-time 8 -o /dev/null -w '%{http_code}' "$public/" 2>/dev/null || true)
  fi

  local app_errors tunnel_errors supervisor_errors
  app_errors=$(recent_errors "$APP_LOG")
  tunnel_errors=$(recent_errors "$TUNNEL_LOG")
  supervisor_errors=$(recent_errors "$SUPERVISOR_LOG")

  jq -n \
    --arg timestamp "$(now_iso)" \
    --argjson appRunning "$app_running" \
    --argjson appSupervisorRunning "$app_supervisor_running" \
    --argjson tunnelRunning "$tunnel_running" \
    --argjson tunnelSupervisorRunning "$tunnel_supervisor_running" \
    --argjson appHealthy "$app_healthy" \
    --argjson appPid "$(pid_json "$APP_PID_FILE")" \
    --argjson appSupervisorPid "$(pid_json "$SUPERVISOR_PID_FILE")" \
    --argjson tunnelPid "$(pid_json "$TUNNEL_PID_FILE")" \
    --argjson tunnelSupervisorPid "$(pid_json "$TUNNEL_SUPERVISOR_PID_FILE")" \
    --argjson zrokRunning "$zrok_running" \
    --argjson zrokSupervisorRunning "$zrok_supervisor_running" \
    --argjson zrokHealthy "$zrok_healthy" \
    --argjson zrok "$zrok_status" \
    --arg connections "$connections" \
    --arg public "$public" \
    --arg cloudflarePublic "$cloudflare_public" \
    --arg publicCode "$public_code" \
    --arg host "$APP_HOST" \
    --argjson port "$APP_PORT" \
    --argjson serverRestarts "$(counter "$SERVER_RESTARTS")" \
    --argjson tunnelRestarts "$(counter "$TUNNEL_RESTARTS")" \
    --arg lastServerRestart "$(cat "$LAST_SERVER_RESTART" 2>/dev/null || true)" \
    --arg lastTunnelRestart "$(cat "$LAST_TUNNEL_RESTART" 2>/dev/null || true)" \
    --arg lastChecked "$(cat "$HEALTH_LAST_CHECK" 2>/dev/null || true)" \
    --arg lastSuccess "$(cat "$HEALTH_LAST_SUCCESS" 2>/dev/null || true)" \
    --arg lastFailure "$(cat "$HEALTH_LAST_FAILURE" 2>/dev/null || true)" \
    --arg appErrors "$app_errors" \
    --arg tunnelErrors "$tunnel_errors" \
    --arg supervisorErrors "$supervisor_errors" \
    'def nonempty: if . == "" then null else . end;
     def lines: split("\n") | map(select(length > 0));
     {
       timestamp: $timestamp,
       server: {
         pid: $appPid,
         supervisorPid: $appSupervisorPid,
         running: $appRunning,
         supervisorRunning: $appSupervisorRunning,
         healthy: $appHealthy,
         host: $host,
         port: $port
       },
       tunnel: {
         pid: $tunnelPid,
         supervisorPid: $tunnelSupervisorPid,
         running: $tunnelRunning,
         supervisorRunning: $tunnelSupervisorRunning,
         connections: ($connections | if . == "" then null else tonumber end),
         connected: ($connections | if . == "" then null else (tonumber > 0) end),
         publicUrl: (if $tunnelRunning then ($cloudflarePublic | nonempty) else null end)
       },
       zrok: $zrok,
       primary: ($public | nonempty),
       recovery: {
         serverRestarts: $serverRestarts,
         tunnelRestarts: $tunnelRestarts,
         lastServerRestart: ($lastServerRestart | nonempty),
         lastTunnelRestart: ($lastTunnelRestart | nonempty)
       },
       health: {
         lastChecked: ($lastChecked | nonempty),
         lastSuccess: ($lastSuccess | nonempty),
         lastFailure: ($lastFailure | nonempty),
         publicStatusCode: ($publicCode | if . == "" then null else tonumber end)
       },
       recentErrors: {
         app: ($appErrors | lines),
         tunnel: ($tunnelErrors | lines),
         supervisor: ($supervisorErrors | lines)
       },
       issues: ([
         (if $appRunning then empty else "server-process-down" end),
         (if $appHealthy then empty else "server-http-unhealthy" end),
         (if ($tunnelRunning or $zrokRunning) then empty else "tunnel-process-down" end),
         (if ($tunnelSupervisorRunning or $zrokSupervisorRunning) then empty else "tunnel-supervisor-down" end),
         (if $zrokRunning then
            (if $zrokHealthy then empty else "zrok-unhealthy" end)
          elif $tunnelRunning then
            (if $connections == "" then "tunnel-connection-unknown"
             elif ($connections | tonumber) > 0 then empty
             else "tunnel-no-active-connector" end)
          else empty end),
         (if $public == "" then "public-url-unknown" else empty end),
         (if $publicCode == "" or $publicCode == "200" then empty else "public-http-" + $publicCode end)
       ])
     }'
}

status() {
  local mode=${1:-json}
  local data
  data=$(status_json)
  if [ "$mode" = "--human" ] || [ "$mode" = "human" ]; then
    printf '%s\n' "$data" | jq -r '"server:     \(if .server.running then "running" else "stopped" end) pid=\(.server.pid // "-") supervisor=\(.server.supervisorPid // "-") healthy=\(.server.healthy)\ntunnel:     \(if .tunnel.running then "running" else "stopped" end) pid=\(.tunnel.pid // "-") supervisor=\(.tunnel.supervisorPid // "-") connections=\(.tunnel.connections // "unknown")\nzrok:       \(if .zrok == null then "not-installed" elif .zrok.running then "running" else "stopped" end) pid=\(.zrok.pid // "-") supervisor=\(.zrok.supervisorPid // "-") healthy=\(.zrok.healthy // false)\nprimary:    \(.primary // "none")\nlast ok:    \(.health.lastSuccess // "none")\nlast fail:  \(.health.lastFailure // "none")\nrestarts:   server=\(.recovery.serverRestarts) cloudflare=\(.recovery.tunnelRestarts) zrok=\(.zrok.restarts // 0)\nissues:     \(if (.issues | length) == 0 then "none" else (.issues | join(", ")) end)"'
  else
    printf '%s\n' "$data"
  fi
}

logs() {
  local which=${1:-app}
  case "$which" in
    app) tail -n 100 "$APP_LOG" 2>/dev/null || true ;;
    tunnel) tail -n 100 "$TUNNEL_LOG" 2>/dev/null || true ;;
    supervisor) tail -n 100 "$SUPERVISOR_LOG" 2>/dev/null || true ;;
    tunnel-supervisor) tail -n 100 "$TUNNEL_SUPERVISOR_LOG" 2>/dev/null || true ;;
    *) die "Unknown log: $which (use app, tunnel, supervisor, or tunnel-supervisor)" ;;
  esac
}

__supervise() {
  trap 'touch "$STOP_FILE"; if [ -n "${child:-}" ]; then kill -TERM "$child" 2>/dev/null || true; fi; exit 0' TERM INT

  export HOST=$APP_HOST
  export PORT=$APP_PORT
  export NODE_ENV=production
  export PROTOCOL_HEADER=x-forwarded-proto
  export HOST_HEADER=host
  export ADDRESS_HEADER=X-Forwarded-For
  export XFF_DEPTH=1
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
    local started
    started=$(date +%s)
    node --env-file="$ENV_FILE" "$BUILD_DIR" >>"$APP_LOG" 2>&1 &
    child=$!
    printf '%s\n' "$child" > "$APP_PID_FILE"

    local health_failures=0
    while kill -0 "$child" 2>/dev/null; do
      sleep 30
      kill -0 "$child" 2>/dev/null || break
      if app_health; then
        health_failures=0
      else
        health_failures=$((health_failures + 1))
        log "Server health check failed ($health_failures/3)"
        if [ "$health_failures" -ge 3 ]; then
          log "Server unhealthy for 90s; terminating it for a supervised restart"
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
    rm -f "$APP_PID_FILE"

    [ -f "$STOP_FILE" ] && break
    local runtime=$(( $(date +%s) - started ))
    if [ "$runtime" -ge 120 ]; then
      attempt=0
    fi
    attempt=$((attempt + 1))
    increment_counter "$SERVER_RESTARTS"
    now_iso > "$LAST_SERVER_RESTART"
    local delay=$((attempt < 5 ? attempt * 2 : 10))
    log "Server exited with code $code after ${runtime}s; restarting in ${delay}s"
    sleep "$delay"
  done

  rm -f "$SUPERVISOR_PID_FILE"
}

__tunnel_supervise() {
  trap 'touch "$TUNNEL_STOP_FILE"; if [ -n "${child:-}" ]; then kill -TERM "$child" 2>/dev/null || true; fi; exit 0' TERM INT

  local attempt=0
  local child=''
  while [ ! -f "$TUNNEL_STOP_FILE" ]; do
    local offset
    offset=$(stat -c %s "$TUNNEL_LOG" 2>/dev/null || printf '0')
    log "Starting cloudflared"
    local started
    started=$(date +%s)
    cloudflared tunnel --url "http://$APP_HOST:$APP_PORT" --no-autoupdate >>"$TUNNEL_LOG" 2>&1 &
    child=$!
    printf '%s\n' "$child" > "$TUNNEL_PID_FILE"

    local url=''
    for _ in $(seq 1 45); do
      if ! kill -0 "$child" 2>/dev/null; then
        break
      fi
      url=$(tail -c +"$((offset + 1))" "$TUNNEL_LOG" 2>/dev/null \
        | grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' \
        | head -n 1 || true)
      [ -n "$url" ] && break
      sleep 1
    done

    if [ -z "$url" ]; then
      log "cloudflared did not publish a URL within 45s; terminating it"
      kill -TERM "$child" 2>/dev/null || true
    else
      local previous
      previous=$(public_url 2>/dev/null || true)
      if [ "$previous" != "$url" ]; then
        printf '%s\n' "$url" > "$URL_FILE"
        printf '%s %s -> %s\n' "$(now_iso)" "${previous:-none}" "$url" >> "$URL_CHANGES_LOG"
        log "Public URL changed: ${previous:-none} -> $url"
      fi

      local zero_connections=0
      while kill -0 "$child" 2>/dev/null; do
        sleep 30
        kill -0 "$child" 2>/dev/null || break
        local connections
        connections=$(tunnel_connections || true)
        if [ -n "$connections" ] && [ "$connections" -eq 0 ]; then
          zero_connections=$((zero_connections + 1))
          log "Tunnel has no active connector ($zero_connections/3)"
        else
          zero_connections=0
          if [ -n "$connections" ] && [ "$connections" -gt 0 ]; then
            now_iso > "$RUNTIME_DIR/tunnel-last-success"
          fi
        fi
        if [ "$zero_connections" -ge 3 ]; then
          log "Tunnel had no active connector for 90s; terminating cloudflared for a supervised restart"
          kill -TERM "$child" 2>/dev/null || true
          break
        fi
      done
    fi

    set +e
    wait "$child"
    local code=$?
    set -e
    child=''
    rm -f "$TUNNEL_PID_FILE" "$URL_FILE"

    [ -f "$TUNNEL_STOP_FILE" ] && break
    local runtime=$(( $(date +%s) - started ))
    if [ "$runtime" -ge 120 ]; then
      attempt=0
    fi
    attempt=$((attempt + 1))
    increment_counter "$TUNNEL_RESTARTS"
    now_iso > "$LAST_TUNNEL_RESTART"
    local delay=$((attempt < 6 ? attempt * 5 : 60))
    log "cloudflared exited with code $code after ${runtime}s; restarting in ${delay}s"
    sleep "$delay"
  done

  rm -f "$TUNNEL_SUPERVISOR_PID_FILE"
}

case "${1:-}" in
  start) start_app ;;
  stop) stop_app ;;
  restart) restart_app ;;
  status) status "${2:-json}" ;;
  health) health ;;
  logs) logs "${2:-app}" ;;
  tunnel-start) start_tunnel ;;
  tunnel-stop) stop_tunnel ;;
  zrok-start)
    [ -x "$ZROK_MODULE" ] || die "zrok module is not installed"
    bash "$ZROK_MODULE" start
    ;;
  zrok-stop)
    [ -x "$ZROK_MODULE" ] || die "zrok module is not installed"
    bash "$ZROK_MODULE" stop
    ;;
  url) primary_url || die "No active tunnel URL" ;;
  up | recover)
    start_app
    if zrok_available && bash "$ZROK_MODULE" start; then
      if pid_running "$TUNNEL_SUPERVISOR_PID_FILE" || pid_running "$TUNNEL_PID_FILE"; then
        log "zrok is primary; stopping the Cloudflare tunnel (fallback configuration remains)"
        stop_tunnel || true
      fi
    else
      log "zrok is unavailable; starting the Cloudflare fallback"
      start_tunnel
    fi
    ;;
  down)
    if [ -x "$ZROK_MODULE" ]; then bash "$ZROK_MODULE" stop || true; fi
    stop_tunnel || true
    stop_app
    release_wake_lock
    ;;
  __supervise) __supervise ;;
  __tunnel_supervise) __tunnel_supervise ;;
  *)
    usage
    exit 2
    ;;
esac
