import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { zipSync } from 'fflate';

const root = fileURLToPath(new URL('..', import.meta.url));
const encoder = new TextEncoder();

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => {
        if (address && typeof address === 'object') resolve(address.port);
        else reject(new Error('Could not allocate a local port.'));
      });
    });
  });
}

async function waitForServer(origin, child) {
  let exited = false;
  child.once('exit', () => {
    exited = true;
  });

  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (exited) throw new Error('Production server exited before becoming ready.');
    try {
      const response = await fetch(`${origin}/`, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await delay(100);
  }

  throw new Error('Production server did not become ready in time.');
}

async function expectStatus(origin, path, status) {
  const response = await fetch(`${origin}${path}`, { signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, status, `${path} returned ${response.status}, expected ${status}`);
  return response;
}

const port = await freePort();
const origin = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['build'], {
  cwd: root,
  env: {
    ...process.env,
    ORIGIN: origin,
    BODY_SIZE_LIMIT: '8M',
    HOST: '127.0.0.1',
    PORT: String(port)
  },
  stdio: ['ignore', 'pipe', 'pipe']
});

let stdout = '';
let stderr = '';
child.stdout.on('data', (chunk) => {
  stdout += chunk;
});
child.stderr.on('data', (chunk) => {
  stderr += chunk;
});

const checks = [];

try {
  await waitForServer(origin, child);

  const routes = [
    '/',
    '/characters',
    '/characters/3001',
    '/tide-scars',
    '/tide-scars/400401',
    '/skills',
    '/skills/1',
    '/equipment',
    '/equipment/601016',
    '/items',
    '/items?tab=source',
    '/items/itemdb-200001-material',
    '/source-items/goods-100001',
    '/enemies',
    '/enemies/1001',
    '/buffs',
    '/buffs/90001',
    '/drops',
    '/drops/1',
    '/recipes',
    '/recipes/recipe-70001',
    '/story',
    '/story/avg-1',
    '/stages/1001',
    '/search?q=Zero',
    '/database',
    '/database/Hero',
    '/admin',
    '/api/raw/Hero'
  ];

  for (const route of routes) {
    await expectStatus(origin, route, 200);
    checks.push(`${route} 200`);
  }

  await expectStatus(origin, '/not-a-route', 404);
  checks.push('/not-a-route 404');

  const raw = await expectStatus(origin, '/api/raw/Hero', 200);
  const etag = raw.headers.get('etag');
  assert.ok(etag, 'raw API did not return an ETag');
  const notModified = await fetch(`${origin}/api/raw/Hero`, {
    headers: { 'if-none-match': etag },
    signal: AbortSignal.timeout(5000)
  });
  assert.equal(notModified.status, 304, 'raw API did not honor If-None-Match');
  checks.push('/api/raw/Hero 304 with ETag');

  const jsonForm = new FormData();
  jsonForm.append('payload', '[{"ID":1,"Name":"Alpha","Value":null},{"ID":1,"Name":"Beta"}]');
  const jsonResponse = await fetch(`${origin}/admin?/inspect`, {
    method: 'POST',
    headers: { Origin: origin, Accept: 'text/html' },
    body: jsonForm,
    signal: AbortSignal.timeout(5000)
  });
  const jsonBody = await jsonResponse.text();
  assert.equal(jsonResponse.status, 200, 'JSON dry-run action failed');
  assert.match(jsonBody, /Alpha/, 'JSON dry-run did not render the sample');
  checks.push('POST /admin?/inspect 200');

  const archive = zipSync({
    'Hero.json': encoder.encode(JSON.stringify([{ ID: 1, Name: 'Alpha' }, { ID: 1, Name: 'Beta' }])),
    'nested/Skill.json': encoder.encode(JSON.stringify({ ID: 9, Name: 'Skill' })),
    '../evil.json': encoder.encode('{}'),
    'notes.txt': encoder.encode('not json')
  });
  const zipForm = new FormData();
  zipForm.append('zip', new Blob([archive], { type: 'application/zip' }), 'smoke.zip');
  const zipResponse = await fetch(`${origin}/admin?/inspectZip`, {
    method: 'POST',
    headers: { Origin: origin, Accept: 'text/html' },
    body: zipForm,
    signal: AbortSignal.timeout(5000)
  });
  const zipBody = await zipResponse.text();
  assert.equal(zipResponse.status, 200, 'ZIP dry-run action failed');
  assert.match(zipBody, /Hero\.json/, 'ZIP dry-run did not render the inspected entry');
  assert.match(zipBody, /\.\.\/evil\.json/, 'ZIP dry-run did not report the unsafe path');
  checks.push('POST /admin?/inspectZip 200');

  const crowdinForm = new FormData();
  const crowdinResponse = await fetch(`${origin}/admin?/syncCrowdin`, {
    method: 'POST',
    headers: { Origin: origin, Accept: 'text/html' },
    body: crowdinForm,
    signal: AbortSignal.timeout(5000)
  });
  const crowdinBody = await crowdinResponse.text();
  assert.equal(crowdinResponse.status, 200, 'Crowdin preview action failed');
  assert.match(crowdinBody, /CROWDIN_PROJECT_ID|Crowdin/i, 'Crowdin action did not render its configuration state');
  checks.push('POST /admin?/syncCrowdin 200 (not configured)');

  for (const check of checks) console.log(`ok ${check}`);
  console.log(`Smoke test passed (${checks.length} checks).`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  if (stdout.trim()) console.error(`--- server stdout ---\n${stdout.trim()}`);
  if (stderr.trim()) console.error(`--- server stderr ---\n${stderr.trim()}`);
  process.exitCode = 1;
} finally {
  child.kill('SIGTERM');
  await Promise.race([
    new Promise((resolve) => child.once('exit', resolve)),
    delay(3000).then(() => child.kill('SIGKILL'))
  ]);
}
