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

test('status command never prints credential-like values', () => {
  const text = fs.readFileSync(path.join(ROOT, 'scripts/operations/ops-status.mjs'), 'utf8');
  assert.doesNotMatch(text, /CROWDIN_PERSONAL_TOKEN\s*=/);
  assert.doesNotMatch(text, /ghp_[A-Za-z0-9]{20,}/);
});
