import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const SUPERVISOR = path.join(ROOT, 'scripts/operations/zeroera-supervisor.sh');
const WATCHDOG = path.join(ROOT, 'scripts/operations/crowdin-schedule-watchdog.mjs');

function bashSyntax(script) {
  const result = spawnSync('bash', ['-n', script], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
}

test('operations scripts are syntactically valid bash/node', () => {
  bashSyntax(SUPERVISOR);
  bashSyntax(path.join(ROOT, 'scripts/operations/termux-boot-zeroera.sh'));
  const check = spawnSync(process.execPath, ['--check', WATCHDOG], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stderr);
  const opsCheck = spawnSync(process.execPath, ['--check', path.join(ROOT, 'scripts/operations/ops-status.mjs')], { encoding: 'utf8' });
  assert.equal(opsCheck.status, 0, opsCheck.stderr);
});

test('supervisor refuses duplicate instances via PID liveness', () => {
  const text = fs.readFileSync(SUPERVISOR, 'utf8');
  assert.match(text, /already running/);
  assert.match(text, /kill -0/);
  assert.match(text, /cmdline/);
  assert.match(text, /zeroera-supervisor\.lock/);
});

test('watchdog flags stale syncs and accepts recent successes', () => {
  const recent = {
    runs: [
      {
        databaseId: 1,
        event: 'workflow_dispatch',
        status: 'completed',
        conclusion: 'success',
        createdAt: new Date(Date.now() - 5 * 60000).toISOString(),
        updatedAt: new Date(Date.now() - 4 * 60000).toISOString()
      }
    ]
  };
  const stale = {
    runs: [
      {
        databaseId: 2,
        event: 'schedule',
        status: 'completed',
        conclusion: 'success',
        createdAt: new Date(Date.now() - 10 * 60 * 60000).toISOString(),
        updatedAt: new Date(Date.now() - 10 * 60 * 60000).toISOString()
      }
    ]
  };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zeroera-watchdog-'));
  for (const [name, payload, expectedStatus] of [
    ['recent.json', recent, 0],
    ['stale.json', stale, 2]
  ]) {
    const file = path.join(dir, name);
    fs.writeFileSync(file, JSON.stringify(payload));
    const result = spawnSync(process.execPath, [WATCHDOG, '--fixture', file], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(result.status, expectedStatus, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.verdict, expectedStatus === 0 ? 'HEALTHY' : 'STALE');
  }
  fs.rmSync(dir, { recursive: true, force: true });
});

test('watchdog auto-dispatch is gated and deduped', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zeroera-watchdog-dispatch-'));
  const staleFile = path.join(dir, 'stale.json');
  fs.writeFileSync(staleFile, JSON.stringify({
    runs: [{
      databaseId: 9, event: 'schedule', status: 'completed', conclusion: 'success',
      createdAt: new Date(Date.now() - 600 * 60000).toISOString(),
      updatedAt: new Date(Date.now() - 600 * 60000).toISOString()
    }]
  }));
  const gated = spawnSync(process.execPath, [WATCHDOG, '--fixture', staleFile, '--dispatch-if-stale'], {
    cwd: ROOT, encoding: 'utf8', env: { ...process.env, ZEROERA_ALLOW_AUTO_DISPATCH: '0' }
  });
  const gatedReport = JSON.parse(gated.stdout);
  assert.equal(gatedReport.dispatch.dispatched, false);
  assert.match(gatedReport.dispatch.reason, /ZEROERA_ALLOW_AUTO_DISPATCH/);

  const dry = spawnSync(process.execPath, [WATCHDOG, '--fixture', staleFile, '--dispatch-if-stale', '--dry-run'], {
    cwd: ROOT, encoding: 'utf8', env: { ...process.env, ZEROERA_ALLOW_AUTO_DISPATCH: '1' }
  });
  const dryReport = JSON.parse(dry.stdout);
  assert.equal(dryReport.dispatch.dispatched, false);
  assert.equal(dryReport.dispatch.dryRun, true);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('child processes never inherit the deploy lock fd', () => {
  const watcher = fs.readFileSync(path.join(ROOT, 'scripts/production-auto-deploy.sh'), 'utf8');
  const supervisor = fs.readFileSync(SUPERVISOR, 'utf8');
  // A spawned production supervisor inheriting fd 9 keeps flock held forever
  // and blocks every later deploy cycle.
  for (const script of [watcher, supervisor]) {
    assert.match(script, /9>&-/);
  }
  assert.match(watcher, /supervisor\.sh.*9>&-/);
});

test('boot script resolves supervisor by existence and pins production state', () => {
  const boot = fs.readFileSync(path.join(ROOT, 'scripts/operations/termux-boot-zeroera.sh'), 'utf8');
  // Repo scripts are mode 600; an -x test would silently skip boot recovery.
  assert.doesNotMatch(boot, /\[ ! -x .*zeroera-supervisor/);
  assert.match(boot, /\.zeroera-production-deploy/);
  assert.match(boot, /ZEROERA_STATE_DIR=/);
  assert.match(boot, /--preflight/);
});

test('status command never prints credential-like values', () => {
  const text = fs.readFileSync(path.join(ROOT, 'scripts/operations/ops-status.mjs'), 'utf8');
  assert.doesNotMatch(text, /CROWDIN_PERSONAL_TOKEN\s*=/);
  assert.doesNotMatch(text, /ghp_[A-Za-z0-9]{20,}/);
});
