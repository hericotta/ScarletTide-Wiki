#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
ROOT=$(cd -- "$SCRIPT_DIR/.." && pwd)
RUNTIME_DIR=${ZEROERA_RUNTIME_DIR:-"$ROOT/.runtime"}
STATE_DIR="$RUNTIME_DIR/localization-agent"
STATUS_FILE="$STATE_DIR/status.json"
LOG_FILE="$STATE_DIR/agent.log"
PID_FILE="$STATE_DIR/agent.pid"
STOP_FILE="$STATE_DIR/stop"
DEPLOY_BRANCH=${ZEROERA_DEPLOY_BRANCH:-dev/zeroera-hosting}
POLL_SECONDS=${ZEROERA_SYNC_INTERVAL:-300}

mkdir -p "$STATE_DIR"
chmod 700 "$STATE_DIR"

log() {
  printf '[localization-agent] %s\n' "$*" >&2
}

now_iso() {
  date -u +%Y-%m-%dT%H:%M:%SZ
}

write_status() {
  local state=$1
  local detail=${2:-}
  local local_sha=${3:-}
  local remote_sha=${4:-}
  jq -n \
    --arg timestamp "$(now_iso)" \
    --arg state "$state" \
    --arg detail "$detail" \
    --arg branch "$DEPLOY_BRANCH" \
    --arg localSha "$local_sha" \
    --arg remoteSha "$remote_sha" \
    --arg lastSuccess "$(cat "$STATE_DIR/last-success" 2>/dev/null || true)" \
    --arg lastError "$(cat "$STATE_DIR/last-error" 2>/dev/null || true)" \
    '{
      timestamp: $timestamp,
      state: $state,
      detail: (if $detail == "" then null else $detail end),
      branch: $branch,
      localSha: (if $localSha == "" then null else $localSha end),
      remoteSha: (if $remoteSha == "" then null else $remoteSha end),
      lastSuccess: (if $lastSuccess == "" then null else $lastSuccess end),
      lastError: (if $lastError == "" then null else $lastError end)
    }' > "$STATUS_FILE"
}

mark_error() {
  printf '%s %s\n' "$(now_iso)" "$*" > "$STATE_DIR/last-error"
}

git_at_root() {
  git -C "$ROOT" "$@"
}

snapshot_normalized() {
  local normalized="$ROOT/data/normalized"
  [ -d "$normalized" ] || return 0
  local snapshot="$STATE_DIR/last-good/normalized"
  mkdir -p "$STATE_DIR/last-good"
  rm -rf "$snapshot.tmp"
  cp -a "$normalized" "$snapshot.tmp"
  rm -rf "$snapshot"
  mv "$snapshot.tmp" "$snapshot"
  now_iso > "$STATE_DIR/last-good/timestamp"
}

restore_normalized() {
  local snapshot="$STATE_DIR/last-good/normalized"
  [ -d "$snapshot" ] || {
    mark_error "No last-known-good normalized snapshot to restore"
    return 1
  }
  local normalized="$ROOT/data/normalized"
  if [ -e "$normalized" ]; then
    mv "$normalized" "$STATE_DIR/failed-normalized.$(date -u +%Y%m%dT%H%M%SZ)"
  fi
  cp -a "$snapshot" "$normalized"
}

once() {
  local apply=false
  [ "${1:-}" = "--apply" ] && apply=true

  git_at_root fetch origin "$DEPLOY_BRANCH" >/dev/null 2>&1 || {
    write_status network-error "git fetch failed"
    mark_error "git fetch failed"
    return 0
  }

  local local_sha remote_sha
  local_sha=$(git_at_root rev-parse HEAD)
  remote_sha=$(git_at_root rev-parse "origin/$DEPLOY_BRANCH")

  if [ "$local_sha" = "$remote_sha" ]; then
    write_status up-to-date "already at origin/$DEPLOY_BRANCH" "$local_sha" "$remote_sha"
    return 0
  fi

  if [ -n "$(git_at_root status --porcelain)" ]; then
    write_status blocked-dirty "working tree has uncommitted changes; refusing to pull" "$local_sha" "$remote_sha"
    return 0
  fi

  if ! git_at_root merge-base --is-ancestor HEAD "origin/$DEPLOY_BRANCH"; then
    write_status diverged "local branch is not an ancestor of origin/$DEPLOY_BRANCH" "$local_sha" "$remote_sha"
    mark_error "Local branch diverged; no reset or force checkout was attempted"
    return 0
  fi

  if [ "$apply" = false ]; then
    write_status update-available "run with --apply to deploy" "$local_sha" "$remote_sha"
    return 0
  fi

  snapshot_normalized
  if ! git_at_root merge --ff-only "origin/$DEPLOY_BRANCH" >>"$LOG_FILE" 2>&1; then
    write_status failed-checkout "fast-forward merge failed" "$local_sha" "$remote_sha"
    mark_error "Fast-forward merge failed"
    return 0
  fi

  if [ -d "$ROOT/data/crowdin" ] && ! node "$ROOT/scripts/crowdin/validate-translations.mjs" >>"$LOG_FILE" 2>&1; then
    restore_normalized || true
    write_status failed-validation "Crowdin translation validation failed; previous normalized data restored" "$local_sha" "$remote_sha"
    mark_error "Crowdin translation validation failed"
    return 0
  fi

  if ! (cd "$ROOT" && npm run data:build >>"$LOG_FILE" 2>&1); then
    restore_normalized || true
    write_status failed-build "data:build failed; previous normalized data restored" "$local_sha" "$remote_sha"
    mark_error "data:build failed"
    return 0
  fi

  if ! (cd "$ROOT" && npm run data:validate >>"$LOG_FILE" 2>&1); then
    restore_normalized || true
    write_status failed-data-validation "data:validate failed; previous normalized data restored" "$local_sha" "$remote_sha"
    mark_error "data:validate failed"
    return 0
  fi

  if [ -x "$ROOT/scripts/zeroera-local-hosting.sh" ]; then
    "$ROOT/scripts/zeroera-local-hosting.sh" restart >>"$LOG_FILE" 2>&1 || {
      restore_normalized || true
      write_status failed-restart "normalized data restored because the server restart failed" "$local_sha" "$remote_sha"
      mark_error "Server restart failed"
      return 0
    }
  fi

  printf '%s %s\n' "$(now_iso)" "$remote_sha" > "$STATE_DIR/last-success"
  write_status deployed "Crowdin translation update activated (en, vi)" "$remote_sha" "$remote_sha"
}

run_loop() {
  local apply=false
  [ "${1:-}" = "--apply" ] && apply=true
  rm -f "$STOP_FILE"
  printf '%s\n' "$$" > "$PID_FILE"
  trap 'touch "$STOP_FILE"; exit 0' TERM INT
  while [ ! -f "$STOP_FILE" ]; do
    if [ "$apply" = true ]; then once --apply; else once; fi
    sleep "$POLL_SECONDS"
  done
  rm -f "$PID_FILE"
}

pid_running() {
  [ -f "$PID_FILE" ] || return 1
  local pid
  pid=$(cat "$PID_FILE" 2>/dev/null || true)
  case "$pid" in
    '' | *[!0-9]*) return 1 ;;
  esac
  kill -0 "$pid" 2>/dev/null
}

start() {
  if pid_running; then
    log "Agent already running (pid $(cat "$PID_FILE"))"
    return 0
  fi
  rm -f "$STOP_FILE"
  rotate_log() {
    [ -f "$LOG_FILE" ] || return 0
    [ "$(stat -c %s "$LOG_FILE")" -gt 5242880 ] && mv "$LOG_FILE" "$LOG_FILE.$(date -u +%Y%m%dT%H%M%SZ)"
  }
  rotate_log
  nohup setsid bash "$0" run --apply >>"$LOG_FILE" 2>&1 &
  local pid=$!
  for _ in $(seq 1 10); do
    if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
      log "Agent started (pid $(cat "$PID_FILE"))"
      return 0
    fi
    sleep 1
  done
  printf '%s\n' "$pid" > "$PID_FILE"
  log "Agent launched (pid $pid)"
}

stop() {
  touch "$STOP_FILE"
  if pid_running; then
    local pid
    pid=$(cat "$PID_FILE")
    kill -TERM "$pid" 2>/dev/null || true
    for _ in $(seq 1 10); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 1
    done
    kill -KILL "$pid" 2>/dev/null || true
  fi
  rm -f "$PID_FILE"
  log "Agent stopped"
}

status() {
  local data='null'
  [ -f "$STATUS_FILE" ] && data=$(cat "$STATUS_FILE")
  jq -n \
    --argjson data "$data" \
    --argjson running "$(pid_running && printf true || printf false)" \
    --argjson pid "$(pid_running && cat "$PID_FILE" || printf null)" \
    --arg branch "$DEPLOY_BRANCH" \
    --argjson interval "$POLL_SECONDS" \
    --arg logFile "$(realpath --relative-to="$ROOT" "$LOG_FILE" 2>/dev/null || printf '%s' "$LOG_FILE")" \
    '{running: $running, pid: $pid, branch: $branch, pollSeconds: $interval, logFile: $logFile, last: $data}'
}

case "${1:-}" in
  once) once "${2:-}" ;;
  run) run_loop "${2:-}" ;;
  start) start ;;
  stop) stop ;;
  status) status ;;
  logs) tail -n 100 "$LOG_FILE" 2>/dev/null || true ;;
  *)
    cat >&2 <<'EOF'
Usage: scripts/localization-sync-agent.sh COMMAND

  once [--apply]   Check once; default is read-only
  run [--apply]    Poll every ZEROERA_SYNC_INTERVAL seconds (default 300)
  start            Start run --apply under setsid
  stop             Stop the agent
  status           Structured status JSON
  logs             Last 100 log lines
EOF
    exit 2
    ;;
esac
