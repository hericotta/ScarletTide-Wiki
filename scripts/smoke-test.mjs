import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import path from 'node:path';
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

const u16le = (buf, offset) => buf[offset] | (buf[offset + 1] << 8);
const u24le = (buf, offset) => buf[offset] | (buf[offset + 1] << 8) | (buf[offset + 2] << 16);
const u32le = (buf, offset) =>
  buf[offset] + (buf[offset + 1] << 8) + (buf[offset + 2] << 16) + (buf[offset + 3] << 24);

function parseWebp(buf) {
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF', 'served WebP has no RIFF header');
  assert.equal(buf.toString('ascii', 8, 12), 'WEBP', 'served WebP has no WEBP signature');
  const declared = u32le(buf, 4) + 8;
  assert.ok(buf.length >= declared, `served WebP is truncated (${buf.length} < ${declared})`);
  let offset = 12;
  let animated = false;
  let alpha = false;
  let frames = 0;
  let loop = null;
  let durationMs = 0;
  let width = 0;
  let height = 0;
  while (offset + 8 <= buf.length) {
    const fourcc = buf.toString('ascii', offset, offset + 4);
    const length = u32le(buf, offset + 4);
    const data = offset + 8;
    if (data + length > buf.length) throw new Error(`served WebP has a truncated ${fourcc} chunk`);
    if (fourcc === 'VP8X' && length >= 10) {
      animated = Boolean(buf[data] & 0x02);
      alpha = Boolean(buf[data] & 0x10);
      width = u24le(buf, data + 4) + 1;
      height = u24le(buf, data + 7) + 1;
    } else if (fourcc === 'ANIM' && length >= 6) {
      loop = u16le(buf, data + 4);
    } else if (fourcc === 'ANMF') {
      frames += 1;
      if (length >= 15) durationMs += u24le(buf, data + 12);
    }
    offset = data + length + (length % 2);
  }
  return { animated, alpha, frames, loop, durationMs, width, height, bytes: buf.length };
}

const checks = [];

const splashRegistry = JSON.parse(
  fs.readFileSync(path.join(root, 'data', 'assets', 'splash-registry.json'), 'utf8')
);
const buildClientDir = [path.join(root, 'build', 'client'), path.join(root, 'build')].find(
  (candidate) => fs.existsSync(path.join(candidate, 'assets')) || fs.existsSync(path.join(candidate, 'placeholders'))
);
assert.ok(buildClientDir, 'production build is missing the static asset tree; run npm run build first');
for (const entry of splashRegistry.assets) {
  const relative = entry.path.replace(/^\//, '');
  const source = path.join(root, 'static', relative);
  const built = path.join(buildClientDir, relative);
  assert.ok(fs.existsSync(source), `static splash is missing ${entry.path}`);
  assert.ok(fs.existsSync(built), `production build is missing ${entry.path}`);
  const sourceHash = crypto.createHash('sha256').update(fs.readFileSync(source)).digest('hex');
  const builtHash = crypto.createHash('sha256').update(fs.readFileSync(built)).digest('hex');
  assert.equal(builtHash, sourceHash, `production build changed ${entry.path}`);
  assert.equal(sourceHash, entry.sha256, `static splash does not match the registry: ${entry.path}`);
}
checks.push(`production build contains all ${splashRegistry.assets.length} registry splash assets byte-for-byte`);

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

  const animationEntry = splashRegistry.assets.find(
    (entry) => entry.base === 'AXE' && entry.scope === 'tidemark' && entry.mode === 'dynamic'
  );
  assert.ok(animationEntry, 'splash registry has no AXE tidemark animation');
  const animationPath = animationEntry.path;
  const animationResponse = await fetch(`${origin}${animationPath}`, {
    headers: { 'accept-encoding': 'identity' },
    signal: AbortSignal.timeout(15000)
  });
  assert.equal(animationResponse.status, 200, `${animationPath} returned ${animationResponse.status}`);
  assert.match(animationResponse.headers.get('content-type') || '', /^image\/webp\b/, 'animated WebP has the wrong MIME type');
  const animationBytes = Buffer.from(await animationResponse.arrayBuffer());
  const animation = parseWebp(animationBytes);
  assert.equal(animation.animated, true, 'served WebP is not animated');
  assert.equal(animation.frames, animationEntry.frames, `served WebP has ${animation.frames} frames, expected ${animationEntry.frames}`);
  assert.equal(animation.loop, 0, `served WebP loop is ${animation.loop}, expected 0`);
  assert.equal(animation.alpha, true, 'served WebP lost alpha');
  assert.equal(animation.width, animationEntry.width, `served WebP is ${animation.width}px wide, expected the original ${animationEntry.width}px`);
  assert.equal(animation.height, animationEntry.height, `served WebP height differs from the original`);
  const expectedAnimation = fs.readFileSync(path.join(root, 'static', animationPath.replace(/^\//, '')));
  assert.equal(animationBytes.length, expectedAnimation.length, 'served WebP length differs from the build asset');
  assert.equal(
    crypto.createHash('sha256').update(animationBytes).digest('hex'),
    crypto.createHash('sha256').update(expectedAnimation).digest('hex'),
    'served WebP bytes differ from the build asset'
  );
  const contentLength = animationResponse.headers.get('content-length');
  if (contentLength) assert.equal(Number(contentLength), animationBytes.length, 'WebP Content-Length is incorrect');
  checks.push(`${animationPath} 200 animated/image/webp (${animation.frames}f, loop ${animation.loop})`);

  const stillEntry = splashRegistry.assets.find(
    (entry) => entry.base === 'AXE' && entry.scope === 'character' && entry.mode === 'static'
  );
  assert.ok(stillEntry, 'splash registry has no AXE character still');
  const stillPath = stillEntry.path;
  const stillResponse = await fetch(`${origin}${stillPath}`, {
    headers: { 'accept-encoding': 'identity' },
    signal: AbortSignal.timeout(15000)
  });
  assert.equal(stillResponse.status, 200, `${stillPath} returned ${stillResponse.status}`);
  assert.match(stillResponse.headers.get('content-type') || '', /^image\/png\b/, 'still PNG has the wrong MIME type');
  const stillBytes = Buffer.from(await stillResponse.arrayBuffer());
  assert.equal(stillBytes.toString('ascii', stillBytes.length - 8, stillBytes.length - 4), 'IEND', 'served PNG is truncated');
  checks.push(`${stillPath} 200 complete/image/png`);

  const iconResponse = await expectStatus(origin, '/favicon.svg', 200);
  assert.match(iconResponse.headers.get('content-type') || '', /^image\/svg\+xml\b/, 'favicon has the wrong MIME type');
  checks.push('/favicon.svg 200 image/svg+xml');

  const axeCharacter = splashRegistry.assets.find(
    (entry) => entry.base === 'AXE' && entry.scope === 'character'
  );
  const characterPage = await expectStatus(origin, '/characters/5006', 200);
  const characterHtml = await characterPage.text();
  assert.match(characterHtml, new RegExp(axeCharacter.path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'character page does not reference the registry splash');
  assert.match(characterHtml, /fetchpriority="high"/, 'character splash is not marked high priority');
  assert.match(characterHtml, /data-splash-toggle/, 'character page with both modes has no dynamic/still toggle');
  checks.push('/characters/5006 references the registry splash and the mode toggle');

  const tideScarPage = await expectStatus(origin, '/tide-scars/500601', 200);
  const tideScarHtml = await tideScarPage.text();
  assert.match(tideScarHtml, new RegExp(animationPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'Tidemark page does not reference the animated splash');
  assert.match(tideScarHtml, /data-splash-toggle/, 'Tidemark page with both modes has no dynamic/still toggle');
  checks.push('/tide-scars/500601 references animated splash and the mode toggle');

  const stillOnlyPage = await expectStatus(origin, '/tide-scars/300301', 200);
  const stillOnlyHtml = await stillOnlyPage.text();
  assert.doesNotMatch(stillOnlyHtml, /data-splash-toggle/, 'Tidemark page with only a still image shows a dead toggle');
  checks.push('/tide-scars/300301 has no dead toggle');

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
