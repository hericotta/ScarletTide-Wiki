import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// Regression coverage for the production candidate health-check defect:
// an old Vite server squatted on candidate port 3002, the real candidate
// died with EADDRINUSE, and `curl` against 3002 still returned HTTP 200
// from the foreign process, so the watcher recorded a false PASS.
// check_build must now prove bindability before startup, track the exact
// candidate PID, verify the served bytes are this build's bytes, and
// re-verify the PID after every probe. A failure must never touch the
// running production build or the recorded deployed SHA.

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, '..', 'scripts/production-auto-deploy.sh');

const FAKE_SERVER = `
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const mode = process.env.FAKE_MODE || 'good';
if (mode === 'exit') { console.error('fake candidate boom'); process.exit(3); }
const assetFile = path.join(__dirname, 'client', '_app', 'immutable', 'chunks', 'asset.js');
const goodBytes = fs.readFileSync(assetFile);
let died = false;
const server = http.createServer((req, res) => {
  if (req.url.startsWith('/_app/immutable/')) {
    res.writeHead(200, { 'content-type': 'text/javascript' });
    if (mode === 'wrong') res.end('WRONG-BYTES');
    else if (mode === 'old') res.end('OLD-PROCESS-BYTES');
    else if (mode === 'die' && !died) {
      // Die deterministically right after the identity probe is served:
      // every later probe (PID re-verify, route checks) must then fail,
      // regardless of how fast the host machine is.
      died = true;
      res.end(goodBytes, () => process.exit(0));
    } else res.end(goodBytes);
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end('<html>fake candidate</html>');
});
server.on('error', (err) => { console.error(err.code || err.message); process.exit(1); });
const bindPort = mode === 'eaddrinuse' ? Number(process.env.FAKE_BIND_PORT) : Number(process.env.PORT);
server.listen(bindPort, '127.0.0.1', () => console.log('fake listening on ' + bindPort));
`;

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function portAccepts(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.setTimeout(1000);
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
    socket.once('error', () => resolve(false));
  });
}

function makeSandbox(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zeroera-watcher-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const sandboxScript = path.join(root, 'scripts', 'production-auto-deploy.sh');
  fs.mkdirSync(path.dirname(sandboxScript), { recursive: true });
  fs.copyFileSync(SCRIPT, sandboxScript);
  const deployWt = path.join(root, 'deploywt');
  const buildDir = path.join(deployWt, 'build');
  const assetDir = path.join(buildDir, 'client', '_app', 'immutable', 'chunks');
  fs.mkdirSync(assetDir, { recursive: true });
  fs.writeFileSync(path.join(assetDir, 'asset.js'), 'GOOD-CANDIDATE-BYTES\n');
  fs.writeFileSync(path.join(buildDir, 'index.js'), FAKE_SERVER);
  const envFile = path.join(root, '.env');
  fs.writeFileSync(envFile, '');
  const state = path.join(root, '.runtime', 'production');
  fs.mkdirSync(state, { recursive: true });
  return { root, sandboxScript, deployWt, envFile, state };
}

function runCheckBuild(sandbox, { mode = 'good', candidatePort = null, extraEnv = {} } = {}) {
  const env = {
    ...process.env,
    ZEROERA_DEPLOY_WORKTREE: sandbox.deployWt,
    ZEROERA_ENV_FILE: sandbox.envFile,
    ZEROERA_DATA_DIR: path.join(sandbox.root, 'data'),
    FAKE_MODE: mode,
    ...extraEnv
  };
  delete env.ZEROERA_CANDIDATE_PORT;
  if (candidatePort !== null) env.ZEROERA_CANDIDATE_PORT = String(candidatePort);
  const result = spawnSync('bash', ['-c', `source "${sandbox.sandboxScript}"; check_build`], {
    encoding: 'utf8',
    env,
    timeout: 120000
  });
  return { status: result.status, output: `${result.stdout ?? ''}\n${result.stderr ?? ''}` };
}

async function startFakeOldProcess(sandbox, port) {
  const child = spawn(process.execPath, [path.join(sandbox.deployWt, 'build', 'index.js')], {
    env: { ...process.env, FAKE_MODE: 'old', PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('old process did not start')), 10000);
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes('listening')) { clearTimeout(timer); resolve(); }
    });
    child.once('error', (err) => { clearTimeout(timer); reject(err); });
  });
  return child;
}

async function fetchText(port, route = '/') {
  const response = await fetch(`http://127.0.0.1:${port}${route}`);
  return { status: response.status, body: await response.text() };
}

test('candidate on an available port passes and is cleaned up', async (t) => {
  const sandbox = makeSandbox(t);
  const { status, output } = runCheckBuild(sandbox, { mode: 'good' });
  assert.equal(status, 0, output);
  assert.match(output, /event=candidate-health result=pass/);
  const portLine = output.match(/event=candidate-start port=(\d+)/);
  assert.ok(portLine, output);
  assert.equal(await portAccepts(Number(portLine[1])), false, 'candidate process must be stopped after the check');
});

test('port occupied by a foreign process fails immediately and leaves it untouched', async (t) => {
  const sandbox = makeSandbox(t);
  const port = await freePort();
  const old = await startFakeOldProcess(sandbox, port);
  t.after(() => { old.kill('SIGKILL'); });
  const deployedFile = path.join(sandbox.state, 'deployed-sha');
  fs.writeFileSync(deployedFile, 'sentinel-sha\n');

  const { status, output } = runCheckBuild(sandbox, { mode: 'good', candidatePort: port });
  assert.notEqual(status, 0, output);
  assert.match(output, /candidate-port-occupied/);
  assert.match(output, /candidate verification FAILED/);

  const after = await fetchText(port);
  assert.equal(after.status, 200);
  assert.equal(after.body, '<html>fake candidate</html>', 'foreign process must not be killed or replaced');
  assert.equal(fs.readFileSync(deployedFile, 'utf8'), 'sentinel-sha\n', 'deployed SHA must not change on candidate failure');
});

test('candidate startup failure (immediate exit) fails the check', (t) => {
  const sandbox = makeSandbox(t);
  const { status, output } = runCheckBuild(sandbox, { mode: 'exit' });
  assert.notEqual(status, 0, output);
  assert.match(output, /candidate exited before responding/);
  assert.match(output, /candidate verification FAILED/);
});

test('candidate EADDRINUSE is reported and fails the check', async (t) => {
  const sandbox = makeSandbox(t);
  const occupied = await freePort();
  const old = await startFakeOldProcess(sandbox, occupied);
  t.after(() => { old.kill('SIGKILL'); });
  const { status, output } = runCheckBuild(sandbox, {
    mode: 'eaddrinuse',
    extraEnv: { FAKE_BIND_PORT: String(occupied) }
  });
  assert.notEqual(status, 0, output);
  assert.match(output, /EADDRINUSE/);
  assert.match(output, /candidate verification FAILED/);
});

test('HTTP 200 with the wrong deployment identity fails', (t) => {
  const sandbox = makeSandbox(t);
  const { status, output } = runCheckBuild(sandbox, { mode: 'wrong' });
  assert.notEqual(status, 0, output);
  assert.match(output, /asset identity does not match/);
});

test('candidate dying during the health check fails', (t) => {
  const sandbox = makeSandbox(t);
  const { status, output } = runCheckBuild(sandbox, { mode: 'die' });
  assert.notEqual(status, 0, output);
  assert.match(output, /candidate verification FAILED/);
});

test('rollback restores the previous build when production restart fails', (t) => {
  const sandbox = makeSandbox(t);
  const state = sandbox.state;
  fs.mkdirSync(path.join(state, 'build'), { recursive: true });
  fs.writeFileSync(path.join(state, 'build', 'marker.txt'), 'new-bad-build\n');
  const previous = path.join(state, 'build.previous-test');
  fs.mkdirSync(previous, { recursive: true });
  fs.writeFileSync(path.join(previous, 'marker.txt'), 'previous-good-build\n');
  fs.writeFileSync(path.join(state, 'deployed-sha'), 'previous-sha\n');

  const result = spawnSync('bash', ['-c', [
    `source "${sandbox.sandboxScript}"`,
    'restart_production() { return 1; }',
    `restore_previous "${previous}"`
  ].join('; ')], { encoding: 'utf8', timeout: 60000 });

  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.equal(fs.readFileSync(path.join(state, 'build', 'marker.txt'), 'utf8'), 'previous-good-build\n');
  assert.equal(fs.readFileSync(path.join(state, 'deployed-sha'), 'utf8'), 'previous-sha\n', 'rollback must not advance the deployed SHA');
});

// --- deploy_once data pipeline -------------------------------------------------
// deploy_once must build and validate normalized data from the target commit
// before the app build and any promotion. Every failure mode must leave the
// running production build, its paired data, and the deployed SHA untouched.
const FAKE_NPM = `#!/usr/bin/env bash
echo "fake-npm $*" >> "$FAKE_NPM_LOG"
case "$*" in
  "run data:build")
    [ "\${FAKE_DATA_BUILD_RC:-0}" = "0" ] || exit "$FAKE_DATA_BUILD_RC"
    mkdir -p data/normalized data/source/game-tables/ScarletTide-ZeroEra-GameTables
    printf '%s' "\${FAKE_DATA_CONTENT:-good-data}" > data/normalized/marker.json
    printf '{}' > data/normalized/meta.json
    printf 'raw-table' > data/source/game-tables/ScarletTide-ZeroEra-GameTables/Raw.json
    ;;
  "run data:validate") exit "\${FAKE_DATA_VALIDATE_RC:-0}" ;;
  "run build")
    [ "\${FAKE_APP_BUILD_RC:-0}" = "0" ] || exit "$FAKE_APP_BUILD_RC"
    if [ "\${FAKE_BUILD_SLEEP:-0}" = "1" ]; then sleep 10; fi
    mkdir -p build/client
    printf 'new-app' > build/index.js
    ;;
  *) echo "unexpected npm args: $*" >&2; exit 99 ;;
esac
`;

function makeDeploySandbox(t) {
  const sandbox = makeSandbox(t);
  const bin = path.join(sandbox.root, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  const npmPath = path.join(bin, 'npm');
  fs.writeFileSync(npmPath, FAKE_NPM, { mode: 0o755 });
  fs.mkdirSync(path.join(sandbox.state, 'build', 'data'), { recursive: true });
  fs.writeFileSync(path.join(sandbox.state, 'build', 'index.js'), 'old-app');
  fs.writeFileSync(path.join(sandbox.state, 'build', 'data', 'marker.json'), 'old-data');
  fs.writeFileSync(path.join(sandbox.state, 'deployed-sha'), 'oldsha\n');
  return { ...sandbox, bin, npmLog: path.join(sandbox.root, 'npm.log') };
}

function runDeployOnce(sandbox, extraEnv = {}) {
  const harness = [
    `source "${sandbox.sandboxScript}"`,
    'remote_sha() { printf \'%s\\n\' "$FAKE_REMOTE_SHA"; }',
    'ensure_worktree() { :; }',
    'install_deps() { :; }',
    'check_build() { return "${FAKE_CANDIDATE_RC:-0}"; }',
    'restart_production() { return "${FAKE_RESTART_RC:-0}"; }',
    'deploy_once'
  ].join('; ');
  const result = spawnSync('bash', ['-c', harness], {
    encoding: 'utf8',
    timeout: 120000,
    env: {
      ...process.env,
      PATH: `${sandbox.bin}:${process.env.PATH}`,
      ZEROERA_DEPLOY_WORKTREE: sandbox.deployWt,
      ZEROERA_ENV_FILE: sandbox.envFile,
      FAKE_NPM_LOG: sandbox.npmLog,
      FAKE_REMOTE_SHA: 'newsha',
      ...extraEnv
    }
  });
  const stateJson = JSON.parse(fs.readFileSync(path.join(sandbox.state, 'auto-deploy-state.json'), 'utf8'));
  return { status: result.status, output: `${result.stdout ?? ''}\n${result.stderr ?? ''}`, stateJson };
}

function assertProductionUntouched(sandbox, expectedSha = 'oldsha\n') {
  assert.equal(fs.readFileSync(path.join(sandbox.state, 'deployed-sha'), 'utf8'), expectedSha);
  assert.equal(fs.readFileSync(path.join(sandbox.state, 'build', 'index.js'), 'utf8'), 'old-app');
  assert.equal(fs.readFileSync(path.join(sandbox.state, 'build', 'data', 'marker.json'), 'utf8'), 'old-data');
}

test('deploy_once builds data, validates, builds app, then promotes build + paired data', (t) => {
  const sandbox = makeDeploySandbox(t);
  const { status, output, stateJson } = runDeployOnce(sandbox, { FAKE_DATA_CONTENT: 'fresh-data' });
  assert.equal(status, 0, output);
  assert.equal(fs.readFileSync(path.join(sandbox.state, 'deployed-sha'), 'utf8'), 'newsha\n');
  assert.equal(fs.readFileSync(path.join(sandbox.state, 'build', 'index.js'), 'utf8'), 'new-app');
  assert.equal(fs.readFileSync(path.join(sandbox.state, 'build', 'data', 'marker.json'), 'utf8'), 'fresh-data');
  assert.equal(
    fs.readFileSync(path.join(sandbox.state, 'build', 'raw-tables', 'Raw.json'), 'utf8'),
    'raw-table'
  );
  const backups = fs.readdirSync(sandbox.state).filter((name) => name.startsWith('build.previous-'));
  assert.equal(backups.length, 1, 'previous build must be retained for rollback');
  assert.equal(stateJson.lastResult, 'deployed');
  const npmCalls = fs.readFileSync(sandbox.npmLog, 'utf8');
  assert.ok(npmCalls.indexOf('data:build') < npmCalls.indexOf('run build'), 'data must be built before the app');
});

test('deploy_once: data:build failure leaves production untouched', (t) => {
  const sandbox = makeDeploySandbox(t);
  const { status, stateJson } = runDeployOnce(sandbox, { FAKE_DATA_BUILD_RC: '7' });
  assert.notEqual(status, 0);
  assertProductionUntouched(sandbox);
  assert.equal(stateJson.lastResult, 'data-build-failed');
});

test('deploy_once: data:validate failure leaves production untouched', (t) => {
  const sandbox = makeDeploySandbox(t);
  const { status, stateJson } = runDeployOnce(sandbox, { FAKE_DATA_VALIDATE_RC: '7' });
  assert.notEqual(status, 0);
  assertProductionUntouched(sandbox);
  assert.equal(stateJson.lastResult, 'data-validation-failed');
});

test('deploy_once: application build failure leaves production untouched', (t) => {
  const sandbox = makeDeploySandbox(t);
  const { status, stateJson } = runDeployOnce(sandbox, { FAKE_APP_BUILD_RC: '7' });
  assert.notEqual(status, 0);
  assertProductionUntouched(sandbox);
  assert.equal(stateJson.lastResult, 'build-failed');
});

test('deploy_once: candidate failure leaves production untouched', (t) => {
  const sandbox = makeDeploySandbox(t);
  const { status, stateJson } = runDeployOnce(sandbox, { FAKE_CANDIDATE_RC: '1' });
  assert.notEqual(status, 0);
  assertProductionUntouched(sandbox);
  assert.equal(stateJson.lastResult, 'candidate-health-failed');
});

test('deploy_once: restart failure rolls back build and its paired data', (t) => {
  const sandbox = makeDeploySandbox(t);
  const { status, stateJson } = runDeployOnce(sandbox, { FAKE_RESTART_RC: '1', FAKE_DATA_CONTENT: 'fresh-data' });
  assert.notEqual(status, 0);
  assertProductionUntouched(sandbox);
  assert.equal(stateJson.lastResult, 'restart-failed');
});

test('child processes must not inherit the deployment flock (lock survives watcher death)', (t) => {
  const sandbox = makeDeploySandbox(t);
  // Simulate the watcher being killed mid-build: the harness is hard-killed
  // by the spawn timeout while the fake build (and its sleep child) still
  // hold inherited file descriptors. If the build spawn inherits fd 9, the
  // flock stays held by the orphaned sleeper and no future watcher can ever
  // deploy again ("another deployment holds the lock" forever).
  const harness = [
    `source "${sandbox.sandboxScript}"`,
    'remote_sha() { printf \'%s\\n\' "$FAKE_REMOTE_SHA"; }',
    'ensure_worktree() { :; }',
    'install_deps() { :; }',
    'check_build() { return 0; }',
    'restart_production() { return 0; }',
    'deploy_once'
  ].join('; ');
  spawnSync('bash', ['-c', harness], {
    encoding: 'utf8',
    timeout: 2500,
    env: {
      ...process.env,
      PATH: `${sandbox.bin}:${process.env.PATH}`,
      ZEROERA_DEPLOY_WORKTREE: sandbox.deployWt,
      ZEROERA_ENV_FILE: sandbox.envFile,
      FAKE_NPM_LOG: sandbox.npmLog,
      FAKE_REMOTE_SHA: 'newsha',
      FAKE_BUILD_SLEEP: '1'
    }
  });
  const lockPath = path.join(sandbox.state, 'auto-deploy.lock');
  const probe = spawnSync('flock', ['-n', lockPath, 'true'], { encoding: 'utf8', timeout: 10000 });
  assert.equal(probe.status, 0, 'deployment lock must be free after the watcher process died mid-build');
});

test('status reports the selected watcher root and head SHA', (t) => {
  const sandbox = makeSandbox(t);
  const result = spawnSync('bash', ['-c', `source "${sandbox.sandboxScript}"; status`], {
    encoding: 'utf8',
    timeout: 60000,
    env: { ...process.env, ZEROERA_DEPLOY_WORKTREE: sandbox.deployWt }
  });
  assert.equal(result.status, 0, result.stderr);
  const parsed = JSON.parse(result.stdout);
  assert.equal(parsed.watcherRoot, sandbox.root);
  assert.equal(typeof parsed.watcherHeadSha, 'string');
  assert.ok(parsed.watcherHeadSha.length > 0);
});

test('deploy_once: no-op cycle runs no builds at all', (t) => {
  const sandbox = makeDeploySandbox(t);
  const { status, stateJson } = runDeployOnce(sandbox, { FAKE_REMOTE_SHA: 'oldsha' });
  assert.equal(status, 0);
  assertProductionUntouched(sandbox);
  assert.equal(stateJson.lastResult, 'no-change');
  assert.equal(fs.existsSync(sandbox.npmLog), false, 'no npm build may run on a no-op cycle');
});
