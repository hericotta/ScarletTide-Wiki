import { assert, assertAtLeast, assertEqual, assertIncludes, assertMatch } from '../lib/assert.mjs';
import { probe } from '../lib/http.mjs';

async function securityHeaders(url) {
  return probe(url);
}

export const apiTests = [
  {
    id: 'API-001',
    name: 'Raw table endpoint returns provenance JSON with caching and download headers',
    suite: 'api',
    tags: ['regression', 'api'],
    severity: 'P1',
    preconditions: 'A non-empty raw table exists.',
    steps: [
      'Request /api/raw/<first non-empty table>.',
      'Assert HTTP 200, JSON content type, array body and row count.',
      'Assert ETag, cache-control and content-disposition headers.'
    ],
    expected: 'The raw table API returns a complete JSON array with safe cache and download metadata.',
    async run(ctx) {
      const table = ctx.fixtures.table;
      assert(table, 'No raw table fixture available');
      const response = await probe(`${ctx.baseUrl}/api/raw/${encodeURIComponent(table.name)}`);
      assertEqual(response.status, 200, `Raw table returned ${response.status}`);
      assertIncludes(response.headers['content-type'], 'application/json', 'Raw table is not served as JSON');
      assert(Array.isArray(response.json), 'Raw table body is not a JSON array');
      assertEqual(response.json.length, table.records, `Expected ${table.records} rows, got ${response.json.length}`);
      assertMatch(response.headers.etag ?? '', /^".+"$/, 'Raw table response is missing a quoted ETag');
      assertIncludes(response.headers['cache-control'] ?? '', 'public', 'Raw table response is not publicly cacheable');
      assertIncludes(response.headers['cache-control'] ?? '', 'max-age=', 'Raw table response is missing max-age');
      assertIncludes(response.headers['content-disposition'] ?? '', 'inline', 'Raw table response is not inline');
      ctx.setActual(`Table ${table.name} returned ${response.json.length} JSON rows with ETag ${response.headers.etag}.`);
    }
  },
  {
    id: 'API-002',
    name: 'Raw table endpoint returns 304 for a matching If-None-Match ETag',
    suite: 'api',
    tags: ['regression', 'api'],
    severity: 'P2',
    preconditions: 'A raw table endpoint returns an ETag.',
    steps: [
      'Request the table and capture its ETag.',
      'Repeat the request with If-None-Match set to that ETag.',
      'Assert HTTP 304 and an empty body.'
    ],
    expected: 'Conditional raw-table requests return 304 with no body when the ETag matches.',
    async run(ctx) {
      const table = ctx.fixtures.table;
      assert(table, 'No raw table fixture available');
      const first = await probe(`${ctx.baseUrl}/api/raw/${encodeURIComponent(table.name)}`);
      assertEqual(first.status, 200, 'Initial raw table request failed');
      const etag = first.headers.etag;
      assert(etag, 'Initial raw table response has no ETag');
      const second = await probe(`${ctx.baseUrl}/api/raw/${encodeURIComponent(table.name)}`, {
        headers: { 'if-none-match': etag }
      });
      assertEqual(second.status, 304, `Conditional request returned ${second.status}, expected 304`);
      assertEqual(second.bytes, 0, `304 response had a body of ${second.bytes} bytes`);
      ctx.setActual(`ETag ${etag} produced HTTP 304 with an empty body.`);
    }
  },
  {
    id: 'API-003',
    name: 'Unknown raw table returns HTTP 404',
    suite: 'api',
    tags: ['regression', 'api'],
    severity: 'P2',
    preconditions: 'The app is reachable over HTTP.',
    steps: [
      'Request /api/raw/__qa_missing_table__.',
      'Assert HTTP 404 and no JSON array payload.'
    ],
    expected: 'Missing raw tables return 404 instead of an empty successful payload.',
    async run(ctx) {
      const response = await probe(`${ctx.baseUrl}/api/raw/__qa_missing_table__`);
      assertEqual(response.status, 404, `Expected 404 for unknown table, got ${response.status}`);
      assert(!Array.isArray(response.json), 'Unknown table returned a successful JSON array');
      ctx.setActual('Unknown raw table returned HTTP 404 without a JSON payload.');
    }
  },
  {
    id: 'API-004',
    name: 'Security headers are present on app and admin pages',
    suite: 'api',
    tags: ['regression', 'api', 'security'],
    severity: 'P1',
    preconditions: 'The app is reachable over HTTP.',
    steps: [
      'Request / and /admin/login.',
      'Assert nosniff, frame denial, referrer policy, permissions policy, CSP and HSTS headers.'
    ],
    expected: 'Core security headers are consistently applied to app and admin responses.',
    async run(ctx) {
      for (const path of ['/', '/admin/login']) {
        const response = await probe(`${ctx.baseUrl}${path}`);
        assertEqual(response.status, 200, `${path} returned ${response.status}`);
        assertEqual(response.headers['x-content-type-options'], 'nosniff', `${path} is missing nosniff`);
        assertEqual(response.headers['x-frame-options'], 'DENY', `${path} is missing frame denial`);
        assertIncludes(response.headers['referrer-policy'] ?? '', 'strict-origin', `${path} referrer policy is missing`);
        assertIncludes(response.headers['permissions-policy'] ?? '', 'camera=()', `${path} permissions policy is missing`);
        assertIncludes(response.headers['content-security-policy'] ?? '', "frame-ancestors 'none'", `${path} CSP is missing frame-ancestors`);
        assertIncludes(response.headers['content-security-policy'] ?? '', "object-src 'none'", `${path} CSP is missing object-src`);
        assertIncludes(response.headers['strict-transport-security'] ?? '', 'max-age=', `${path} is missing HSTS`);
      }
      ctx.setActual('App and admin login responses carried nosniff, DENY, referrer, permissions, CSP and HSTS headers.');
    }
  },
  {
    id: 'API-005',
    name: 'Admin route is gated by authentication or warns that auth is not configured',
    suite: 'api',
    tags: ['regression', 'api', 'security', 'admin'],
    severity: 'P0',
    preconditions: 'The app is reachable over HTTP.',
    steps: [
      'Request /admin without following redirects.',
      'If auth is configured, assert a 303 to the admin login page.',
      'If auth is not configured, assert the response explicitly warns about the missing auth configuration.'
    ],
    expected: 'The admin console never silently exposes authenticated tools without auth configured or a login gate.',
    async run(ctx) {
      const response = await probe(`${ctx.baseUrl}/admin`);
      if (response.status === 302 || response.status === 303) {
        assertIncludes(response.headers.location ?? '', '/admin/login', `Admin redirect points to ${response.headers.location}`);
        ctx.setActual(`Admin redirected (${response.status}) to ${response.headers.location}.`);
        return;
      }
      assertEqual(response.status, 200, `Unexpected /admin status ${response.status}`);
      assert(
        /not configured|Chưa cấu hình|未配置/i.test(response.text),
        'Admin page is accessible without auth and does not warn that authentication is unconfigured'
      );
      ctx.setActual('Admin page is accessible only with an explicit not-configured warning (local staging behavior).');
    }
  },
  {
    id: 'API-006',
    name: 'Local splash asset is served with the expected image type',
    suite: 'api',
    tags: ['regression', 'api', 'assets'],
    severity: 'P2',
    preconditions: 'The local static splash asset exists.',
    steps: [
      'Request /assets/splash/Andoni_idle.webp.',
      'Assert HTTP 200, image content type and a non-zero body.'
    ],
    expected: 'The local splash asset endpoint serves an image successfully.',
    async run(ctx) {
      const response = await probe(`${ctx.baseUrl}/assets/splash/Andoni_idle.webp`);
      assertEqual(response.status, 200, `Splash asset returned ${response.status}`);
      assertIncludes(response.headers['content-type'] ?? '', 'image/webp', 'Splash asset has an unexpected content type');
      assertAtLeast(response.bytes, 1000, `Splash asset body is only ${response.bytes} bytes`);
      ctx.setActual(`Splash asset served ${response.bytes} bytes as ${response.headers['content-type']}.`);
    }
  },
  {
    id: 'API-007',
    name: 'Global-search JSON API reuses the index, groups real types and rejects non-public paths',
    suite: 'api',
    tags: ['regression', 'api', 'shell'],
    severity: 'P1',
    preconditions: 'The search index is built and the app is reachable over HTTP.',
    steps: [
      'Request /api/search?q=Rydon.',
      'Assert JSON groups contain the character result /characters/3001.',
      'Assert every returned path is public (never /admin).',
      'Request a whitespace-only query and assert an empty result set.'
    ],
    expected: 'The shell search endpoint wraps the existing index without exposing private routes or changing search semantics.',
    async run(ctx) {
      const response = await probe(`${ctx.baseUrl}/api/search?q=${encodeURIComponent('Rydon')}`);
      assertEqual(response.status, 200, `Global search API returned ${response.status}`);
      assertIncludes(response.headers['content-type'] ?? '', 'application/json', 'Global search API is not JSON');
      assert(Array.isArray(response.json.groups), 'Global search API has no groups array');
      const items = response.json.groups.flatMap((group) => group.items);
      assertAtLeast(items.length, 1, 'Global search API returned no items for Rydon');
      assert(
        items.some((item) => item.path === '/characters/3001'),
        'Global search API did not return /characters/3001 for Rydon'
      );
      const nonPublic = items.filter((item) => !String(item.path).startsWith('/') || String(item.path).startsWith('/admin'));
      assertEqual(nonPublic.length, 0, `Global search API exposed non-public paths: ${nonPublic.map((item) => item.path).join(', ')}`);

      const empty = await probe(`${ctx.baseUrl}/api/search?q=${encodeURIComponent('   ')}`);
      assertEqual(empty.status, 200, 'Whitespace query did not return 200');
      assertEqual(empty.json.groups.length, 0, 'Whitespace query returned groups');
      assertEqual(empty.json.total, 0, 'Whitespace query returned a non-zero total');
      ctx.setActual(`Rydon returned ${items.length} grouped items including /characters/3001; whitespace query returned an empty payload.`);
    }
  }
];

export const adminTests = [
  {
    id: 'ADM-001',
    name: 'Admin login page is present and safe to inspect without credentials',
    suite: 'admin',
    tags: ['regression', 'admin', 'security'],
    severity: 'P1',
    preconditions: 'The local staging app is running; no real credential is used.',
    steps: [
      'Open /admin/login.',
      'Assert the login H1 and either the password form or the not-configured warning.',
      'Do not enter any real password.'
    ],
    expected: 'The admin login surface is explicit and safe to inspect without credentials.',
    async run(ctx) {
      await ctx.goto('/admin/login');
      const heading = await ctx.page.locator('#main-content h1').first().textContent();
      assert(heading && heading.trim().length > 0, 'Admin login H1 is empty');
      const password = ctx.page.locator('input[name="password"]');
      const body = await ctx.page.locator('#main-content').innerText();
      const hasForm = (await password.count()) > 0;
      if (hasForm) {
        assert(await password.isVisible(), 'Admin password input exists but is not visible');
        assertEqual(await password.getAttribute('type'), 'password', 'Admin password input is not type=password');
        assert(/Sign in|Đăng nhập|登录/i.test(body), 'Admin login form has no sign-in control text');
        ctx.setActual(`Admin login form rendered with H1 "${heading.trim()}"; no credentials submitted.`);
      } else {
        assert(/not configured|Chưa cấu hình|未配置/i.test(body), 'Admin login page has neither a form nor a not-configured warning');
        ctx.setActual(`Admin login reports not-configured with H1 "${heading.trim()}"; no credentials submitted.`);
      }
    }
  },
  {
    id: 'ADM-002',
    name: 'Invalid admin password is rejected without creating a session',
    suite: 'admin',
    tags: ['regression', 'admin', 'security'],
    severity: 'P1',
    preconditions: 'Admin auth is configured in local staging; a deliberately invalid password is supplied.',
    steps: [
      'Open /admin/login.',
      'Submit the form with a unique invalid password, never a real credential.',
      'Assert the error message and that no admin_session cookie was created.'
    ],
    expected: 'Invalid credentials are rejected with an explicit error and no authenticated session.',
    async run(ctx) {
      await ctx.goto('/admin/login');
      const password = ctx.page.locator('input[name="password"]');
      if (!(await password.count())) {
        ctx.skip('Admin authentication is not configured in this environment; invalid-login test not applicable.');
      }
      await password.fill('qa-invalid-password-never-used-20261208');
      await ctx.page.locator('form[action="?/login"] button[type="submit"]').click();
      await ctx.page.waitForTimeout(900);
      const body = await ctx.page.locator('#main-content').innerText();
      assert(
        /Incorrect password|invalid|không đúng|密码不正确/i.test(body),
        `Invalid login did not show an explicit error. Body excerpt: ${body.slice(0, 300)}`
      );
      const cookies = await ctx.context.cookies();
      const session = cookies.find((cookie) => cookie.name === 'admin_session');
      assert(!session, 'An admin_session cookie was created after an invalid password');
      assertEqual(new URL(ctx.page.url()).pathname, '/admin/login', 'Invalid login navigated away from the login page');
      ctx.setActual('Invalid password was rejected with an error and no admin_session cookie was created.');
    }
  },
  {
    id: 'ADM-003',
    name: 'Unauthenticated admin dry-run action is rejected when auth is configured',
    suite: 'admin',
    tags: ['regression', 'admin', 'security'],
    severity: 'P1',
    preconditions: 'Admin auth is configured in local staging.',
    steps: [
      'Detect whether the admin login form is configured.',
      'POST a benign empty inspect payload to /admin?/inspect without a session.',
      'Assert the request is rejected with 401 or a login redirect and no analysis result.'
    ],
    expected: 'The dry-run inspect action requires an authenticated session when auth is configured; unauthenticated requests never receive analysis output.',
    async run(ctx) {
      const login = await probe(`${ctx.baseUrl}/admin/login`);
      if (!/type="password"/.test(login.text)) {
        ctx.skip('Admin authentication is not configured; unauthenticated action enforcement is not applicable.');
      }
      const body = new URLSearchParams({ payload: '{}' }).toString();
      const response = await probe(`${ctx.baseUrl}/admin?/inspect`, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          origin: ctx.baseUrl,
          accept: 'text/html,application/json;q=0.9,*/*;q=0.8'
        },
        body
      });
      const location = response.headers.location ?? '';
      const isUnauthorized = response.status === 401;
      const isLoginRedirect =
        (response.status === 302 || response.status === 303) && /^\/admin\/login(?:[?#]|$)/.test(location);
      assert(
        isUnauthorized || isLoginRedirect,
        `Unauthenticated inspect returned ${response.status} location=${location || '(none)'}; expected 401 or a redirect to /admin/login`
      );
      assert(
        !/payloadLength|duplicateIds|fieldDetails|"fields"\s*:/.test(response.text),
        'Unauthenticated inspect response contained analysis output'
      );
      const setCookie = response.headers['set-cookie'] ?? '';
      assert(!/admin_session/i.test(setCookie), 'Unauthenticated inspect response created an admin session cookie');
      ctx.setActual(
        isUnauthorized
          ? 'Unauthenticated admin inspect was rejected with HTTP 401; no payload was analyzed.'
          : `Unauthenticated admin inspect was redirected to ${location}; no payload was analyzed.`
      );
    }
  }
];
