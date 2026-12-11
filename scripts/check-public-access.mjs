#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const URL_FILE = path.join(ROOT, '.runtime', 'public-url');
const ZROK_URL_FILE = path.join(ROOT, '.runtime', 'zrok-url');
const ZROK_PID_FILE = path.join(ROOT, '.runtime', 'zrok.pid');
const PASSWORD_FILE = path.join(ROOT, '.runtime', 'admin-password.txt');

function pidAlive(file) {
  try {
    const pid = Number(fs.readFileSync(file, 'utf8').trim());
    if (!Number.isInteger(pid) || pid <= 0) return false;
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

const primaryFile =
  pidAlive(ZROK_PID_FILE) && fs.existsSync(ZROK_URL_FILE) ? ZROK_URL_FILE : URL_FILE;
const base = (
  process.argv[2] ||
  (fs.existsSync(primaryFile) ? fs.readFileSync(primaryFile, 'utf8').trim() : '')
).replace(/\/+$/, '');
if (!base) {
  console.error('Usage: node scripts/check-public-access.mjs https://your-tunnel.example');
  process.exit(2);
}
if (!base.startsWith('https://')) {
  console.error('Refusing to test a non-HTTPS public URL.');
  process.exit(2);
}

let failures = 0;
function pass(label, detail = '') {
  console.log(`ok   ${label}${detail ? ` (${detail})` : ''}`);
}
function fail(label, detail = '') {
  failures += 1;
  console.error(`FAIL ${label}${detail ? ` (${detail})` : ''}`);
}

const routes = [
  '/',
  '/characters',
  '/tide-scars',
  '/skills',
  '/equipment',
  '/items',
  '/enemies',
  '/buffs',
  '/drops',
  '/recipes',
  '/story',
  '/database',
  '/search?q=Zero',
  '/admin/login'
];

for (const route of routes) {
  try {
    const response = await fetch(`${base}${route}`, { redirect: 'manual' });
    const type = response.headers.get('content-type') || '';
    if (response.status === 200 && type.includes('text/html')) pass(route, `${response.status} ${type}`);
    else fail(route, `${response.status} ${type}`);
    if (route === '/') {
      const expectedHeaders = {
        'x-content-type-options': 'nosniff',
        'x-frame-options': 'DENY',
        'referrer-policy': 'strict-origin-when-cross-origin',
        'permissions-policy': 'camera=(), microphone=(), geolocation=()',
        'strict-transport-security': 'max-age=31536000'
      };
      for (const [name, expected] of Object.entries(expectedHeaders)) {
        const actual = response.headers.get(name);
        if (actual === expected) pass(`header ${name}`, actual);
        else fail(`header ${name}`, `${actual} != ${expected}`);
      }
      const csp = response.headers.get('content-security-policy') || '';
      if (csp.includes("frame-ancestors 'none'") && csp.includes("object-src 'none'")) {
        pass('header content-security-policy', csp);
      } else {
        fail('header content-security-policy', csp);
      }
    }
    await response.arrayBuffer();
  } catch (error) {
    fail(route, error instanceof Error ? error.message : String(error));
  }
}

const publicProbe = (() => {
  try {
    const registry = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'data', 'assets', 'splash-registry.json'), 'utf8')
    );
    const entry = registry.assets.find((item) => item.format === 'Animated WebP');
    if (entry) return { path: entry.path, type: 'image/webp' };
  } catch {
    /* fall through to a retained still */
  }
  return { path: '/assets/splash/AXE_FullArt-T.png', type: 'image/png' };
})();

try {
  const response = await fetch(`${base}${publicProbe.path}`);
  const type = response.headers.get('content-type') || '';
  const bytes = (await response.arrayBuffer()).byteLength;
  if (response.status === 200 && type === publicProbe.type && bytes > 0) pass(publicProbe.path, `${type}, ${bytes} bytes`);
  else fail(publicProbe.path, `${response.status} ${type} ${bytes} bytes`);
} catch (error) {
  fail(publicProbe.path, error instanceof Error ? error.message : String(error));
}

try {
  const response = await fetch(`${base}/admin`, { redirect: 'manual' });
  const location = response.headers.get('location') || '';
  const resolved = new URL(location, base).toString();
  if (response.status === 303 && resolved.startsWith(`${base}/admin/login`)) {
    pass('/admin redirects to login over HTTPS', resolved.replace(base, ''));
  } else {
    fail('/admin redirects to login over HTTPS', `${response.status} ${location}`);
  }
  await response.arrayBuffer();
} catch (error) {
  fail('/admin redirect', error instanceof Error ? error.message : String(error));
}

try {
  const response = await fetch(`${base}/admin?/inspect`, {
    method: 'POST',
    headers: {
      origin: base,
      'content-type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({ payload: '{}' }),
    redirect: 'manual'
  });
  if (response.status === 401) pass('unauthenticated admin action rejected', '401');
  else fail('unauthenticated admin action rejected', String(response.status));
  await response.arrayBuffer();
} catch (error) {
  fail('unauthenticated admin action', error instanceof Error ? error.message : String(error));
}

if (!fs.existsSync(PASSWORD_FILE)) {
  console.log('skip admin login/session check (no .runtime/admin-password.txt)');
} else {
  const password = fs.readFileSync(PASSWORD_FILE, 'utf8').trim();
  try {
    const login = await fetch(`${base}/admin/login?/login`, {
      method: 'POST',
      headers: {
        origin: base,
        'content-type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({ password, redirect: '/admin' }),
      redirect: 'manual'
    });
    const setCookie = login.headers.get('set-cookie') || '';
    const hasSession = /admin_session=/.test(setCookie);
    const secure = /;\s*Secure/i.test(setCookie);
    const httpOnly = /;\s*HttpOnly/i.test(setCookie);
    if (hasSession && secure && httpOnly) pass('admin login sets Secure HttpOnly session');
    else fail('admin login session cookie', `session=${hasSession} secure=${secure} httpOnly=${httpOnly}`);

    if (hasSession) {
      const cookie = setCookie.split(';')[0];
      const admin = await fetch(`${base}/admin`, {
        headers: { cookie },
        redirect: 'manual'
      });
      const body = await admin.text();
      if (admin.status === 200 && !/admin\/login/.test(body)) pass('authenticated admin page');
      else fail('authenticated admin page', `${admin.status}`);
    }
    await login.arrayBuffer();
  } catch (error) {
    fail('admin login/session', error instanceof Error ? error.message : String(error));
  }
}

if (failures > 0) {
  console.error(`Public access check failed: ${failures} failure(s).`);
  process.exit(1);
}
console.log('Public access check passed.');
