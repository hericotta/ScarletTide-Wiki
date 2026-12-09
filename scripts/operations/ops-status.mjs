#!/usr/bin/env node
/**
 * Unified ZeroERA operational status.
 *
 * Reads the watcher state, PID files, Crowdin registry/sync status and the
 * schedule watchdog verdict, then prints one JSON document. It never prints
 * secrets. Exit code is non-zero when a critical service is down.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const STATE_DIR = process.env.ZEROERA_STATE_DIR || path.join(ROOT, '.runtime', 'production');
const OPS_DIR = process.env.ZEROERA_OPS_DIR || path.join(ROOT, 'data', 'operations');

function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}
function pidAlive(pidFile, needle) {
  try {
    const pid = Number(fs.readFileSync(pidFile, 'utf8').trim());
    if (!Number.isInteger(pid) || pid <= 0) return false;
    process.kill(pid, 0);
    if (!needle) return true;
    const cmdline = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' ');
    return cmdline.includes(needle) || cmdline.includes('supervisor') || cmdline.includes('build') || cmdline.includes('zrok');
  } catch {
    return false;
  }
}
function run(cmd, args) {
  const result = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout || '', stderr: result.stderr || '' };
}
function httpProbe(url, timeoutMs = 8000) {
  const started = Date.now();
  const result = run('curl', ['-sS', '-m', String(Math.ceil(timeoutMs / 1000)), '-o', '/dev/null', '-w', '%{http_code} %{time_starttransfer}', url]);
  const [code, ttfb] = String(result.stdout || '000 0').trim().split(/\s+/);
  return { code, ttfbSeconds: Number(ttfb || 0), durationMs: Date.now() - started };
}

const deployedSha = (() => {
  try { return fs.readFileSync(path.join(STATE_DIR, 'deployed-sha'), 'utf8').trim(); } catch { return ''; }
})();
const originMainSha = run('git', ['rev-parse', 'origin/main']).stdout.trim();
const headSha = run('git', ['rev-parse', 'HEAD']).stdout.trim();
const registry = readJson(path.join(ROOT, 'data', 'localization', 'languages.json'), {});
const syncStatus = readJson(path.join(ROOT, 'data', 'crowdin', 'sync-status.json'), {});
const watcherState = readJson(path.join(STATE_DIR, 'auto-deploy-state.json'), {});
const healthState = readJson(path.join(OPS_DIR, 'health-state.json'), {});

const services = {
  applicationSupervisor: pidAlive(path.join(STATE_DIR, 'supervisor.pid'), 'supervisor.sh'),
  applicationChild: pidAlive(path.join(STATE_DIR, 'server.pid'), 'production/build'),
  deploymentWatcher: pidAlive(path.join(STATE_DIR, 'watcher.pid'), 'production-auto-deploy.sh'),
  unifiedSupervisor: pidAlive(path.join(STATE_DIR, 'zeroera-supervisor.pid'), 'zeroera-supervisor.sh'),
  zrokSupervisor: pidAlive(path.join(STATE_DIR, 'zrok-supervisor.pid'), 'zrok-public-supervisor.sh'),
  zrokShare: pidAlive(path.join(STATE_DIR, 'zrok-share.pid'), 'zrok share reserved')
};

const PUBLIC_URL = (process.env.PUBLIC_BASE_URL || 'https://sisyphus.share.zrok.io').replace(/\/+$/, '');

const local = httpProbe('http://127.0.0.1:3001/');
const publicProbe = httpProbe(`${PUBLIC_URL}/`, 20000);

const watchdogRun = run(process.execPath, [
  path.join(ROOT, 'scripts/operations/crowdin-schedule-watchdog.mjs'),
  '--repo',
  'hericotta/Sisyphus-Deck'
]);
let watchdog = null;
try { watchdog = JSON.parse(watchdogRun.stdout); } catch { watchdog = null; }

const criticalDown =
  !services.applicationChild ||
  local.code !== '200';
const degraded =
  criticalDown ||
  !services.deploymentWatcher ||
  !services.zrokSupervisor ||
  !services.zrokShare ||
  publicProbe.code !== '200' ||
  !!(watchdog && watchdog.stale);

const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  overall: criticalDown ? 'FAILED' : degraded ? 'DEGRADED' : 'HEALTHY',
  git: {
    headSha: headSha || null,
    originMainSha: originMainSha || null,
    deployedSha: deployedSha || null,
    upToDate: Boolean(deployedSha && originMainSha && deployedSha === originMainSha)
  },
  services,
  health: {
    local: { http: local.code, ttfbSeconds: local.ttfbSeconds },
    public: { http: publicProbe.code, ttfbSeconds: publicProbe.ttfbSeconds, url: PUBLIC_URL }
  },
  crowdin: {
    registryUpdatedAt: registry.generatedAt ?? null,
    registrySource: registry.source ?? null,
    counts: registry.project?.counts ?? null,
    lastSyncAt: syncStatus.lastSyncAt ?? null,
    targetLanguages: syncStatus.targetLanguages ?? null
  },
  watcher: {
    lastBuildResult: watcherState.lastBuildResult ?? healthState.watcher?.lastBuildResult ?? null,
    lastHealthCheck: watcherState.lastHealthCheck ?? healthState.watcher?.lastHealthCheck ?? null,
    lastDeployAt: watcherState.lastDeployAt ?? healthState.watcher?.lastDeployAt ?? null,
    lastDeploySha: watcherState.lastDeploySha ?? healthState.watcher?.lastDeploySha ?? null,
    lastResult: watcherState.lastResult ?? healthState.watcher?.lastResult ?? null,
    lastError: watcherState.lastError ?? healthState.watcher?.lastError ?? null
  },
  scheduleWatchdog: watchdog,
  ownerActionRequired: [
    ...(watchdog && watchdog.stale
      ? ['Authorize an external scheduler (or wait for GitHub native schedule) to dispatch crowdin-sync.yml every 30 minutes']
      : []),
    ...(!services.zrokSupervisor || !services.zrokShare
      ? ['Restart the existing zrok public supervisor (zeroera-supervisor.sh recover does this automatically)']
      : [])
  ]
};

console.log(JSON.stringify(report, null, 2));
process.exitCode = criticalDown ? 1 : 0;
