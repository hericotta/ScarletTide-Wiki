#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
ROOT=$(cd -- "$SCRIPT_DIR/.." && pwd)
STATE="$ROOT/.runtime/production"
LOG="$STATE/auto-deploy.log"
LOCK="$STATE/auto-deploy.lock"
DEPLOYED="$STATE/deployed-sha"
WATCH_PID="$STATE/watcher.pid"
STOP="$STATE/watcher-stop"
STATE_JSON="$STATE/auto-deploy-state.json"
INTERVAL=${ZEROERA_DEPLOY_INTERVAL:-300}
DEPLOY_WT=${ZEROERA_DEPLOY_WORKTREE:-"$HOME/.zeroera-production-deploy"}
DEPS_HASH="$DEPLOY_WT/.zeroera-node-modules-lock"
PUBLIC_URL=https://sisyphus.share.zrok.io
PRODUCTION_PORT=${ZEROERA_PRODUCTION_PORT:-3001}
BUILD_TIMEOUT=${ZEROERA_BUILD_TIMEOUT:-900}
ENV_FILE=${ZEROERA_ENV_FILE:-"$ROOT/.env"}
NORMALIZED_DATA=${ZEROERA_DATA_DIR:-"$ROOT/data/normalized"}

mkdir -p "$STATE"
exec 9>"$LOCK"

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
log() {
  local line
  line="$(now) $*"
  if [ "${ZEROERA_WATCHER_MODE:-0}" = "1" ]; then
    printf '%s\n' "$line" >>"$LOG"
  else
    printf '%s\n' "$line" | tee -a "$LOG" >&2
  fi
}
die() { log "ERROR: $*"; exit 1; }

set_state() {
  local key=$1 value=${2:-} tmp="$STATE_JSON.tmp.$$"
  if [ -f "$STATE_JSON" ]; then
    jq --arg k "$key" --arg v "$value" '.[$k] = $v' "$STATE_JSON" >"$tmp"
  else
    jq -n --arg k "$key" --arg v "$value" '{($k): $v}' >"$tmp"
  fi
  mv "$tmp" "$STATE_JSON"
}

pid_running() {
  local file=$1 pid
  [ -f "$file" ] || return 1
  pid=$(cat "$file" 2>/dev/null || true)
  case "$pid" in '' | *[!0-9]*) return 1 ;; esac
  kill -0 "$pid" 2>/dev/null
}

watcher_running() { pid_running "$WATCH_PID"; }

remote_sha() {
  git -C "$ROOT" fetch origin main >/dev/null 2>&1
  git -C "$ROOT" rev-parse origin/main
}

deployed_sha() { cat "$DEPLOYED" 2>/dev/null || true; }

port_open() {
  node -e '
    const net = require("node:net");
    const socket = net.connect({ host: "127.0.0.1", port: Number(process.argv[1]) });
    socket.setTimeout(1000);
    socket.on("connect", () => { socket.destroy(); process.exit(0); });
    socket.on("timeout", () => { socket.destroy(); process.exit(1); });
    socket.on("error", () => process.exit(1));
  ' "$1"
}

free_port() {
  node -e '
    const server = require("node:net").createServer();
    server.listen(0, "127.0.0.1", () => {
      console.log(server.address().port);
      server.close();
    });
  '
}

# Succeeds only if this process can actually bind the port right now.
# A connect probe is not enough: a foreign listener would look "open".
port_is_bindable() {
  node -e '
    const net = require("node:net");
    const server = net.createServer();
    server.once("error", () => process.exit(1));
    server.listen(Number(process.argv[1]), "127.0.0.1", () => server.close(() => process.exit(0)));
  ' "$1"
}

# Is $1 (pid) the process listening on $2 (port)?
# Exit 0 = verified owner, 1 = verified NOT owner, 2 = cannot verify here.
# Android/Termux hides /proc/net/tcp and has no ss, so 2 is expected there;
# callers must then rely on the bind pre-check (port was free before startup),
# the candidate PID staying alive, and the served-asset identity hash.
pid_listens_on_port() {
  local pid=$1 port=$2
  if command -v ss >/dev/null 2>&1; then
    if ss -ltnp 2>/dev/null | grep -E "127\.0\.0\.1:${port}[[:space:]]" | grep -qE "pid=${pid}[,)]"; then
      return 0
    fi
    return 1
  fi
  node -e '
    const fs = require("node:fs");
    const pid = process.argv[1];
    const portHex = Number(process.argv[2]).toString(16).toUpperCase().padStart(4, "0");
    let inodes;
    try {
      inodes = new Set(fs.readdirSync(`/proc/${pid}/fd`).map((fd) => {
        try { return fs.readlinkSync(`/proc/${pid}/fd/${fd}`); } catch { return ""; }
      }).filter((l) => l.startsWith("socket:[")).map((l) => l.slice(8, -1)));
    } catch { process.exit(2); }
    if (inodes.size === 0) process.exit(2);
    let tables = "";
    for (const f of ["/proc/net/tcp", "/proc/net/tcp6"]) {
      try { tables += fs.readFileSync(f, "utf8"); } catch { /* unreadable counts as unverifiable */ }
    }
    if (!tables) process.exit(2);
    for (const line of tables.split("\n").slice(1)) {
      const cols = line.trim().split(/\s+/);
      if (cols.length < 10) continue;
      const local = cols[1].split(":");
      if (local[local.length - 1] === portHex && cols[3] === "0A" && inodes.has(cols[9])) {
        process.exit(0);
      }
    }
    process.exit(1);
  ' "$pid" "$port" 2>/dev/null
}

# Verifies the recorded candidate PID is alive and (where the platform allows
# it) actually owns the listen socket on the candidate port.
candidate_pid_verified() {
  local pid=$1 port=$2 rc=0
  kill -0 "$pid" 2>/dev/null || return 1
  pid_listens_on_port "$pid" "$port" || rc=$?
  case "$rc" in
    0) return 0 ;;
    1)
      log "candidate pid $pid does not own listen socket on port $port"
      return 1
      ;;
    *)
      log "candidate listen ownership unverifiable on this platform (pid=$pid port=$port); relying on bind pre-check + asset identity"
      return 0
      ;;
  esac
}

ensure_worktree() {
  local sha=$1
  if [ ! -d "$DEPLOY_WT/.git" ] && [ ! -f "$DEPLOY_WT/.git" ]; then
    git -C "$ROOT" worktree add --detach "$DEPLOY_WT" "$sha" >>"$LOG" 2>&1
    return
  fi
  [ -z "$(git -C "$DEPLOY_WT" status --porcelain)" ] || die "deploy worktree is dirty"
  git -C "$DEPLOY_WT" checkout --detach "$sha" >>"$LOG" 2>&1
}

install_deps() {
  local lock_hash
  lock_hash=$(sha256sum "$DEPLOY_WT/package-lock.json" | awk '{print $1}')
  if [ ! -d "$DEPLOY_WT/node_modules" ] || [ "$(cat "$DEPS_HASH" 2>/dev/null || true)" != "$lock_hash" ]; then
    (cd "$DEPLOY_WT" && npm ci) >>"$LOG" 2>&1 9>&-
    printf '%s\n' "$lock_hash" >"$DEPS_HASH"
  fi
}

candidate_asset_matches() {
  local port=$1 relative expected actual
  relative=$(cd "$DEPLOY_WT/build/client" && find _app/immutable -type f \( -name '*.css' -o -name '*.js' \) | sort | head -1)
  [ -n "$relative" ] || { log "candidate build has no client asset to identify"; return 1; }
  expected=$(sha256sum "$DEPLOY_WT/build/client/$relative" | awk '{print $1}')
  actual=$(curl -fsS --max-time 5 "http://127.0.0.1:$port/$relative" 2>/dev/null | sha256sum | awk '{print $1}')
  [ "$expected" = "$actual" ]
}

check_build() {
  local tmp_pid='' ok=false candidate_log="$STATE/candidate-check.log"
  local port=${ZEROERA_CANDIDATE_PORT:-}
  # Never assume a port is free: prove bindability before startup. A forced
  # port that is occupied fails the deployment immediately (the original
  # EADDRINUSE defect: an old Vite server on 3002 answered curl with HTTP 200
  # while the real candidate had already died).
  if [ -n "$port" ]; then
    if ! port_is_bindable "$port"; then
      log "event=candidate-port-occupied port=$port; refusing to start candidate"
      log "candidate verification FAILED pid=none port=$port reason=port-not-bindable"
      return 1
    fi
  else
    local attempt
    for attempt in 1 2 3 4 5; do
      port=$(free_port) || return 1
      port_is_bindable "$port" && break
      port=''
      [ "$attempt" = 5 ] && { log "no bindable candidate port after 5 attempts"; return 1; }
    done
  fi
  : >"$candidate_log"
  log "event=candidate-start port=$port"
  (cd "$DEPLOY_WT" && exec env PORT="$port" HOST=127.0.0.1 ORIGIN="$PUBLIC_URL" DATA_DIR="$NORMALIZED_DATA" \
    node --env-file="$ENV_FILE" build) >>"$candidate_log" 2>&1 9>&- &
  tmp_pid=$!
  for _ in $(seq 1 30); do
    if ! kill -0 "$tmp_pid" 2>/dev/null; then
      log "candidate exited before responding on port $port"
      break
    fi
    if curl -fsS --max-time 2 "http://127.0.0.1:$port/" >/dev/null 2>&1; then
      ok=true
      break
    fi
    sleep 1
  done

  if [ "$ok" = true ] && ! candidate_pid_verified "$tmp_pid" "$port"; then
    log "candidate pid $tmp_pid died or lost its listen socket during health check"
    ok=false
  fi
  # Deployment identity: the bytes served must be this build's asset bytes.
  # HTTP 200 alone proves nothing about which process answered.
  if [ "$ok" = true ] && ! candidate_asset_matches "$port"; then
    log "candidate asset identity does not match on port $port (pid=$tmp_pid)"
    ok=false
  fi
  if [ "$ok" = true ] && ! candidate_pid_verified "$tmp_pid" "$port"; then
    log "candidate pid $tmp_pid died during health check"
    ok=false
  fi
  if [ "$ok" = true ]; then
    for route in / /characters /admin/login; do
      if ! curl -fsS --max-time 5 "http://127.0.0.1:$port$route" >/dev/null; then
        log "candidate route failed: $route (pid=$tmp_pid port=$port)"
        ok=false
        break
      fi
    done
  fi
  if [ "$ok" = true ] && ! candidate_pid_verified "$tmp_pid" "$port"; then
    log "candidate pid $tmp_pid died during health check"
    ok=false
  fi
  if grep -qi 'EADDRINUSE' "$candidate_log" 2>/dev/null; then
    log "candidate failed with EADDRINUSE on port $port (pid=$tmp_pid)"
    ok=false
  fi
  if [ "$ok" = false ]; then
    log "candidate verification FAILED pid=$tmp_pid port=$port"
    tail -n 20 "$candidate_log" 2>/dev/null | while IFS= read -r line; do log "candidate-log: $line"; done
  fi

  # Only ever stop the candidate process this deployment started.
  kill -TERM "$tmp_pid" 2>/dev/null || true
  wait "$tmp_pid" 2>/dev/null || true
  log "event=candidate-health result=$([ "$ok" = true ] && printf pass || printf fail) port=$port pid=$tmp_pid"
  [ "$ok" = true ]
}

restart_production() {
  touch "$STATE/stop"
  for kind in server supervisor; do
    local file="$STATE/$kind.pid"
    if [ -f "$file" ]; then
      local process; process=$(cat "$file")
      kill -TERM "$process" 2>/dev/null || true
      for _ in $(seq 1 15); do kill -0 "$process" 2>/dev/null || break; sleep 1; done
      kill -KILL "$process" 2>/dev/null || true
    fi
  done
  rm -f "$STATE/stop"

  for _ in $(seq 1 15); do
    port_open "$PRODUCTION_PORT" || break
    sleep 1
  done
  if port_open "$PRODUCTION_PORT"; then
    log "port $PRODUCTION_PORT is still in use; refusing to start a duplicate server"
    return 1
  fi
  if pgrep -f "$STATE/supervisor.sh" >/dev/null 2>&1; then
    log "an orphan production supervisor is still running; refusing to start a duplicate"
    return 1
  fi

  nohup setsid bash "$STATE/supervisor.sh" >/dev/null 2>&1 9>&- &
  for _ in $(seq 1 40); do
    curl -fsS --max-time 2 "http://127.0.0.1:$PRODUCTION_PORT/" >/dev/null 2>&1 && return 0
    sleep 1
  done
  return 1
}

restore_previous() {
  local previous=$1
  [ -n "$previous" ] && [ -d "$previous" ] || return 1
  mv "$STATE/build" "$STATE/build.failed-$(date -u +%Y%m%dT%H%M%SZ)"
  mv "$previous" "$STATE/build"
  restart_production || true
}

deploy_once() {
  local remote current previous stamp
  set_state lastCheckAt "$(now)"
  remote=$(remote_sha)
  current=$(deployed_sha)
  set_state originMainSha "$remote"
  set_state deployedSha "$current"
  if [ "$remote" = "$current" ]; then
    log "no change: deployed=$current origin/main=$remote"
    set_state lastResult no-change
    return 0
  fi
  if ! flock -n 9; then
    log "another deployment holds the lock"
    set_state lastResult locked
    return 0
  fi
  log "new main commit detected: deployed=${current:-none} remote=$remote"
  set_state lastResult deploying
  set_state lastDeployTargetSha "$remote"
  ensure_worktree "$remote"
  install_deps
  if ! (cd "$DEPLOY_WT" && timeout --kill-after=30 "$BUILD_TIMEOUT" npm run build) >>"$LOG" 2>&1 9>&-; then
    log "build failed; production untouched"
    set_state lastBuildResult failure
    set_state lastError "build failed for $remote"
    set_state lastResult build-failed
    flock -u 9
    return 1
  fi
  set_state lastBuildResult success
  if ! check_build; then
    log "candidate health check failed; production untouched"
    set_state lastHealthCheck failure
    set_state lastError "candidate health check failed for $remote"
    set_state lastResult candidate-health-failed
    flock -u 9
    return 1
  fi
  set_state lastHealthCheck pass

  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  previous="$STATE/build.previous-$stamp"
  [ -d "$STATE/build" ] && mv "$STATE/build" "$previous"
  cp -a "$DEPLOY_WT/build" "$STATE/build"
  if ! restart_production; then
    log "production restart failed; rolling back"
    set_state lastError "production restart failed for $remote"
    restore_previous "$previous" || true
    set_state lastResult restart-failed
    flock -u 9
    return 1
  fi
  printf '%s\n' "$remote" >"$DEPLOYED"
  set_state deployedSha "$remote"
  set_state lastDeployAt "$(now)"
  set_state lastDeploySha "$remote"
  set_state lastError ""
  set_state lastResult deployed
  log "deployed $remote successfully"
  flock -u 9
}

watcher() {
  export ZEROERA_WATCHER_MODE=1
  printf '%s\n' "$$" >"$WATCH_PID"
  set_state watcherPid "$$"
  set_state watcherRunning true
  set_state watcherStartedAt "$(now)"
  trap 'touch "$STOP"; rm -f "$WATCH_PID"; set_state watcherRunning false; exit 0' TERM INT
  while [ ! -f "$STOP" ]; do
    deploy_once || log "deployment attempt failed; will retry after $INTERVAL seconds"
    for _ in $(seq 1 "$INTERVAL"); do
      [ -f "$STOP" ] && break
      sleep 1
    done
  done
  rm -f "$WATCH_PID"
  set_state watcherRunning false
}

start() {
  if watcher_running; then
    log "watcher already running (pid $(cat "$WATCH_PID"))"
    return 0
  fi
  rm -f "$WATCH_PID" "$STOP"
  nohup setsid bash "$0" run >>"$LOG" 2>&1 &
  for _ in $(seq 1 10); do
    if watcher_running; then
      log "watcher started (pid $(cat "$WATCH_PID"))"
      return 0
    fi
    sleep 1
  done
  die "watcher did not start"
}

stop() {
  touch "$STOP"
  if watcher_running; then
    local pid; pid=$(cat "$WATCH_PID")
    kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
    for _ in $(seq 1 15); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
    kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
  fi
  rm -f "$WATCH_PID"
  set_state watcherRunning false
  log "watcher stopped"
}

status() {
  local pid='' running=false deployed remote registry sync local_health state='{}'
  deployed=$(deployed_sha)
  remote=$(git -C "$ROOT" rev-parse origin/main 2>/dev/null || true)
  if watcher_running; then pid=$(cat "$WATCH_PID"); running=true; fi
  registry=$(jq -r '.generatedAt // empty' "$ROOT/data/localization/languages.json" 2>/dev/null || true)
  sync=$(jq -r '.lastSyncAt // empty' "$ROOT/data/crowdin/sync-status.json" 2>/dev/null || true)
  local_health=$(curl -sS --max-time 2 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PRODUCTION_PORT/" 2>/dev/null || true)
  [ -f "$STATE_JSON" ] && state=$(cat "$STATE_JSON")
  jq -n \
    --arg deployed "$deployed" \
    --arg remote "$remote" \
    --arg pid "$pid" \
    --argjson running "$running" \
    --arg interval "$INTERVAL" \
    --arg localHealth "$local_health" \
    --arg registryUpdatedAt "$registry" \
    --arg translationSyncAt "$sync" \
    --arg publicUrl "$PUBLIC_URL" \
    --arg lastLog "$(tail -n 1 "$LOG" 2>/dev/null || true)" \
    --argjson state "$state" \
    '{
      watcherPid: (if $pid == "" then null else $pid end),
      watcherRunning: $running,
      intervalSeconds: ($interval | tonumber),
      deployedSha: (if $deployed == "" then null else $deployed end),
      originMainSha: (if $remote == "" then null else $remote end),
      upToDate: ($deployed != "" and $deployed == $remote),
      localProductionHttp: $localHealth,
      publicUrl: $publicUrl,
      registryUpdatedAt: (if $registryUpdatedAt == "" then null else $registryUpdatedAt end),
      translationSyncAt: (if $translationSyncAt == "" then null else $translationSyncAt end),
      lastBuildResult: ($state.lastBuildResult // null),
      lastHealthCheck: ($state.lastHealthCheck // null),
      lastDeployAt: ($state.lastDeployAt // null),
      lastDeploySha: ($state.lastDeploySha // null),
      lastError: ($state.lastError // null),
      lastResult: ($state.lastResult // null),
      lastCheckAt: ($state.lastCheckAt // null),
      lastLog: $lastLog
    }'
}

if [ "${BASH_SOURCE[0]}" != "$0" ]; then
  return 0
fi

case "${1:-}" in
  once) deploy_once ;;
  run) watcher ;;
  start) start ;;
  stop) stop ;;
  status) status ;;
  *) echo "Usage: $0 {once|run|start|stop|status}" >&2; exit 2 ;;
esac
