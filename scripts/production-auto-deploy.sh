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
INTERVAL=${ZEROERA_DEPLOY_INTERVAL:-300}
DEPLOY_WT=${ZEROERA_DEPLOY_WORKTREE:-"$HOME/.zeroera-production-deploy"}
DEPS_HASH="$DEPLOY_WT/.zeroera-node-modules-lock"
PUBLIC_URL=https://sisyphus.share.zrok.io

mkdir -p "$STATE"
exec 9>"$LOCK"

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" | tee -a "$LOG" >&2; }
die() { log "ERROR: $*"; exit 1; }

remote_sha() {
  git -C "$ROOT" fetch origin main >/dev/null 2>&1
  git -C "$ROOT" rev-parse origin/main
}

deployed_sha() { cat "$DEPLOYED" 2>/dev/null || true; }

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
    (cd "$DEPLOY_WT" && npm ci) >>"$LOG" 2>&1
    printf '%s\n' "$lock_hash" > "$DEPS_HASH"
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
  local port
  port=$(node -e "const n=require('net');const s=n.createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
  case "$port" in
    '' | *[!0-9]*) log "could not allocate a candidate port"; return 1 ;;
  esac

  (cd "$DEPLOY_WT" && exec env PORT="$port" HOST=127.0.0.1 ORIGIN="$PUBLIC_URL" DATA_DIR="$ROOT/data/normalized" \
    node --env-file="$ROOT/.env" build) >>"$LOG" 2>&1 &
  local tmp_pid=$!
  log "candidate pid=$tmp_pid port=$port"
  local ok=false
  for _ in $(seq 1 20); do
    if ! kill -0 "$tmp_pid" 2>/dev/null; then
      log "candidate exited before responding on port $port"
      break
    fi
    if curl -fsS --max-time 2 "http://127.0.0.1:$port/" >/dev/null 2>&1; then ok=true; break; fi
    sleep 1
  done

  if [ "$ok" = true ] && ! kill -0 "$tmp_pid" 2>/dev/null; then
    log "candidate pid $tmp_pid died during health check"
    ok=false
  fi
  if [ "$ok" = true ] && ! candidate_asset_matches "$port"; then
    log "candidate asset identity does not match on port $port (pid=$tmp_pid)"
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
  if [ "$ok" = false ]; then
    log "candidate verification FAILED pid=$tmp_pid port=$port"
  fi

  kill -TERM "$tmp_pid" 2>/dev/null || true
  wait "$tmp_pid" 2>/dev/null || true
  [ "$ok" = true ]
}

restart_production() {
  touch "$STATE/stop"
  for kind in server supervisor; do
    local f="$STATE/$kind.pid"
    if [ -f "$f" ]; then
      local p; p=$(cat "$f")
      kill -TERM "$p" 2>/dev/null || true
      for _ in $(seq 1 15); do kill -0 "$p" 2>/dev/null || break; sleep 1; done
      kill -KILL "$p" 2>/dev/null || true
    fi
  done
  rm -f "$STATE/stop"
  nohup setsid bash "$STATE/supervisor.sh" >/dev/null 2>&1 &
  for _ in $(seq 1 40); do curl -fsS --max-time 2 http://127.0.0.1:3001/ >/dev/null 2>&1 && return 0; sleep 1; done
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
  remote=$(remote_sha)
  current=$(deployed_sha)
  if [ "$remote" = "$current" ]; then
    log "no change: deployed=$current origin/main=$remote"
    return 0
  fi
  if ! flock -n 9; then log "another deployment holds the lock"; return 0; fi
  log "new main commit detected: deployed=${current:-none} remote=$remote"
  ensure_worktree "$remote"
  install_deps
  (cd "$DEPLOY_WT" && npm run build) >>"$LOG" 2>&1 || { log "build failed; production untouched"; flock -u 9; return 1; }
  check_build || { log "candidate health check failed; production untouched"; flock -u 9; return 1; }

  stamp=$(date -u +%Y%m%dT%H%M%SZ)
  previous="$STATE/build.previous-$stamp"
  [ -d "$STATE/build" ] && mv "$STATE/build" "$previous"
  cp -a "$DEPLOY_WT/build" "$STATE/build"
  if ! restart_production; then
    log "production restart failed; rolling back"
    restore_previous "$previous" || true
    flock -u 9
    return 1
  fi
  printf '%s\n' "$remote" > "$DEPLOYED"
  log "deployed $remote successfully"
  flock -u 9
}

watcher() {
  printf '%s\n' "$$" > "$WATCH_PID"
  trap 'touch "$STOP"; exit 0' TERM INT
  while [ ! -f "$STOP" ]; do
    deploy_once || log "deployment attempt failed; will retry after $INTERVAL seconds"
    sleep "$INTERVAL"
  done
  rm -f "$WATCH_PID"
}

start() {
  if [ -f "$WATCH_PID" ] && kill -0 "$(cat "$WATCH_PID")" 2>/dev/null; then log "watcher already running"; return 0; fi
  rm -f "$STOP"
  nohup setsid bash "$0" run >>"$LOG" 2>&1 &
  for _ in $(seq 1 10); do [ -f "$WATCH_PID" ] && return 0; sleep 1; done
  die "watcher did not start"
}

stop() {
  touch "$STOP"
  if [ -f "$WATCH_PID" ]; then
    local pid; pid=$(cat "$WATCH_PID")
    kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
  fi
  log "watcher stopped"
}

status() {
  jq -n \
    --arg deployed "$(deployed_sha)" \
    --arg remote "$(git -C "$ROOT" rev-parse origin/main 2>/dev/null || true)" \
    --arg pid "$(cat "$WATCH_PID" 2>/dev/null || true)" \
    --arg last "$(tail -n 1 "$LOG" 2>/dev/null || true)" \
    '{deployedSha:$deployed, originMainSha:$remote, watcherPid:$pid, lastLog:$last}'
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
