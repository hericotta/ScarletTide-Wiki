import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import net from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { hashPassword } from '../src/lib/server/admin-auth.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const password = 'correct horse battery staple';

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
    if (exited) throw new Error('Auth server exited before becoming ready.');
    try {
      const response = await fetch(`${origin}/admin/login`, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch {
      // still starting
    }
    await delay(100);
  }
  throw new Error('Auth server did not become ready in time.');
}

function sessionCookie(response) {
  const cookies = response.headers.getSetCookie();
  const cookie = cookies.find((value) => value.startsWith('admin_session='));
  assert.ok(cookie, 'expected an admin_session cookie');
  return { header: cookie.split(';')[0], raw: cookie };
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
    PORT: String(port),
    ADMIN_PASSWORD_HASH: hashPassword(password, { N: 1024 }),
    ADMIN_SESSION_SECRET: randomBytes(32).toString('base64url')
  },
  stdio: ['ignore', 'pipe', 'pipe']
});

let stdout = '';
let stderr = '';
child.stdout.on('data', (chunk) => (stdout += chunk));
child.stderr.on('data', (chunk) => (stderr += chunk));

async function request(path, options = {}) {
  return fetch(`${origin}${path}`, {
    redirect: 'manual',
    signal: AbortSignal.timeout(5000),
    ...options,
    headers: {
      Origin: origin,
      Accept: 'text/html',
      ...(options.headers ?? {})
    }
  });
}

function loginBody(extra = {}) {
  const form = new FormData();
  form.set('password', password);
  form.set('redirect', '/admin');
  for (const [key, value] of Object.entries(extra)) form.set(key, value);
  return form;
}

try {
  await waitForServer(origin, child);

  const unauthenticated = await request('/admin');
  assert.equal(unauthenticated.status, 303);
  assert.match(unauthenticated.headers.get('location') ?? '', /^\/admin\/login/);
  console.log('ok unauthenticated /admin redirects to login');

  const loginPage = await request('/admin/login');
  assert.equal(loginPage.status, 200);
  console.log('ok login page renders');

  const wrong = await request('/admin/login?/login', { method: 'POST', body: loginBody({ password: 'wrong-password' }) });
  assert.equal(wrong.status, 400);
  console.log('ok wrong password is rejected');

  const login = await request('/admin/login?/login', { method: 'POST', body: loginBody() });
  assert.equal(login.status, 303);
  assert.equal(login.headers.get('location'), '/admin');
  const cookie = sessionCookie(login);
  assert.match(cookie.raw, /HttpOnly/);
  assert.match(cookie.raw, /SameSite=Strict/);
  console.log('ok correct password creates an httpOnly session');

  const admin = await request('/admin', { headers: { Cookie: cookie.header } });
  assert.equal(admin.status, 200);
  assert.match(await admin.text(), /Đăng xuất|Sign out|退出登录/);
  console.log('ok authenticated admin page renders');

  const inspect = await request('/admin?/inspect', {
    method: 'POST',
    headers: { Cookie: cookie.header },
    body: (() => {
      const form = new FormData();
      form.set('payload', '[{"ID":1,"Name":"Alpha"}]');
      return form;
    })()
  });
  assert.equal(inspect.status, 200);
  console.log('ok authenticated JSON dry-run works');

  const denied = await request('/admin?/inspect', {
    method: 'POST',
    body: (() => {
      const form = new FormData();
      form.set('payload', '[{"ID":1}]');
      return form;
    })()
  });
  assert.ok([303, 401].includes(denied.status), `unauthenticated action returned ${denied.status}`);
  console.log('ok unauthenticated action is denied');

  const logout = await request('/admin?/logout', {
    method: 'POST',
    headers: { Cookie: cookie.header },
    body: new FormData()
  });
  assert.equal(logout.status, 303);
  assert.match(sessionCookie(logout).raw, /Max-Age=0/);
  console.log('ok logout clears the session cookie');

  const afterLogout = await request('/admin');
  assert.equal(afterLogout.status, 303);
  console.log('ok /admin redirects to login without a session cookie');

  console.log('Auth smoke test passed (9 checks).');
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
