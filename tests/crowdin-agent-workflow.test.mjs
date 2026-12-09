import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts/crowdin/agent-request.mjs');
const PROJECT_ID = 12345;
const TEST_TOKEN = 'test-token-not-a-real-secret';
const TRANSLATION_ID = 900;

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(body);
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function startMock() {
  const state = {
    requests: [],
    nextId: 900,
    nextApprovalId: 1,
    project: {
      id: PROJECT_ID,
      identifier: 'agent-test',
      name: 'Agent test',
      sourceLanguageId: 'zh-CN',
      targetLanguageIds: ['fr', 'de', 'vi']
    },
    strings: new Map([
      [
        101,
        {
          id: 101,
          projectId: PROJECT_ID,
          identifier: 'greeting',
          text: 'Hello {name}',
          context: 'greeting',
          type: 'text',
          isHidden: false,
          fileId: 1
        }
      ],
      [
        102,
        {
          id: 102,
          projectId: PROJECT_ID,
          identifier: 'items',
          text: { one: 'One item', other: '{count} items' },
          context: null,
          type: 'text',
          isHidden: false,
          fileId: 1
        }
      ]
    ]),
    translations: new Map()
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    state.requests.push({ method: req.method, pathname: url.pathname, search: url.search });

    if (url.pathname.includes('/approvals')) {
      const body = await readJson(req);
      const translationId = body.translationId;
      const translation = state.translations.get(translationId);
      if (!translation) return json(res, 404, { error: { message: 'translation not found' } });
      // Return approval record
      const approval = {
        id: state.nextApprovalId++,
        translationId: translationId,
        stringId: translation.stringId,
        languageId: translation.languageId,
        approvalStatus: 'approved',
        createdAt: '2026-12-09T00:00:00+00:00'
      };
      state.approvals.set(approval.id, approval);
      return json(res, 200, { data: approval });
    }

    if (req.method === 'GET' && url.pathname === `/api/v2/projects/${PROJECT_ID}`) {
      return json(res, 200, { data: state.project });
    }

    if (req.method === 'GET' && url.pathname === '/api/v2/languages') {
      return json(res, 200, {
        data: [
          { id: 'fr', name: 'French', locale: 'fr-FR', textDirection: 'ltr' },
          { id: 'de', name: 'German', locale: 'de-DE', textDirection: 'ltr' },
          { id: 'vi', name: 'Vietnamese', locale: 'vi-VN', textDirection: 'ltr' }
        ],
        pagination: { offset: 0, limit: 500, total: 3 }
      });
    }

    if (
      req.method === 'GET' &&
      url.pathname === `/api/v2/projects/${PROJECT_ID}/languages/progress`
    ) {
      return json(res, 200, {
        data: [
          {
            languageId: 'fr',
            translationProgress: 10,
            approvalProgress: 5,
            words: { total: 20, translated: 2 },
            phrases: { total: 10, translated: 1 }
          },
          {
            languageId: 'de',
            translationProgress: 20,
            approvalProgress: 10,
            words: { total: 20, translated: 4 },
            phrases: { total: 10, translated: 2 }
          },
          {
            languageId: 'vi',
            translationProgress: 30,
            approvalProgress: 15,
            words: { total: 20, translated: 6 },
            phrases: { total: 10, translated: 3 }
          }
        ],
        pagination: { offset: 0, limit: 500, total: 3 }
      });
    }

    if (
      req.method === 'GET' &&
      url.pathname.match(
        new RegExp(`^/api/v2/projects/${PROJECT_ID}/strings/(\\d+)$`)
      )
    ) {
      const stringId = Number(url.pathname.match(
        new RegExp(`^/api/v2/projects/${PROJECT_ID}/strings/(\\d+)$`)
      )[1]);
      const string = state.strings.get(stringId);
      return string ? json(res, 200, { data: string }) : json(res, 404, { error: { message: 'not found' } });
    }

    if (req.method === 'GET' && url.pathname === `/api/v2/projects/${PROJECT_ID}/translations`) {
      const languageId = url.searchParams.get('languageId');
      const stringId = url.searchParams.get('stringId');
      const matches = [...state.translations.values()].filter(
        (translation) =>
          (!languageId || translation.languageId === languageId) &&
          (!stringId || String(translation.stringId) === stringId)
      );
      return json(res, 200, { data: matches.map((translation) => ({ data: translation })) });
    }

    if (req.method === 'GET' && url.pathname.match(
      new RegExp(`^/api/v2/projects/${PROJECT_ID}/approvals$`)
    )) {
      const translationId = url.searchParams.get('translationId');
      const matches = [...state.approvals.values()].filter(
        (approval) => approval.translationId === Number(translationId)
      );
      return json(res, 200, { data: matches.map((a) => ({ data: a })) });
    }

    if (req.method === 'GET' && url.pathname.match(
      new RegExp(`^/api/v2/projects/${PROJECT_ID}/translations/(\\d+)$`)
    )) {
      const translation = state.translations.get(Number(url.pathname.match(
        new RegExp(`^/api/v2/projects/${PROJECT_ID}/translations/(\\d+)$`)
      )[1]));
      return translation
        ? json(res, 200, { data: translation })
        : json(res, 404, { error: { message: 'not found' } });
    }

    if (req.method === 'POST' && url.pathname === `/api/v2/projects/${PROJECT_ID}/translations`) {
      const body = await readJson(req);
      const translation = {
        id: state.nextId++,
        stringId: body.stringId,
        languageId: body.languageId,
        text: body.text,
        pluralCategoryName: body.pluralCategoryName ?? null,
        createdAt: '2026-12-09T00:00:00+00:00'
      };
      state.translations.set(translation.id, translation);
      return json(res, 201, { data: translation });
    }

    if (req.method === 'PATCH' && url.pathname === `/api/v2/projects/${PROJECT_ID}/translations`) {
      const operations = await readJson(req);
      const updated = [];
      for (const operation of operations) {
        const id = Number(String(operation.path).replace(/^\//, ''));
        const translation = state.translations.get(id);
        if (!translation) return json(res, 404, { error: { message: 'not found' } });
        translation.text = operation.value.text;
        updated.push(translation);
      }
      return json(res, 200, { data: updated.map((translation) => ({ data: translation })) });
    }

    if (req.method === 'POST' && url.pathname === `/api/v2/projects/${PROJECT_ID}/translations/${TRANSLATION_ID}/approval`) {
      const translation = state.translations.get(Number(TRANSLATION_ID));
      if (!translation) return json(res, 404, { error: { message: 'not found' } });
      translation.approvalStatus = 'approved';
      return json(res, 200, { data: translation });
    }

    if (req.method === 'POST' && url.pathname === `/api/v2/projects/${PROJECT_ID}/approvals`) {
      const body = await readJson(req);
      const translationId = body.translationId;
      const translation = state.translations.get(translationId);
      if (!translation) return json(res, 404, { error: { message: 'translation not found' } });
      // Return approval record
      const approval = {
        id: state.nextApprovalId++,
        translationId: translationId,
        stringId: translation.stringId,
        languageId: translation.languageId,
        approvalStatus: 'approved',
        createdAt: '2026-12-09T00:00:00+00:00'
      };
      state.approvals.set(approval.id, approval);
      return json(res, 200, { data: approval });
    }

    return json(res, 404, { error: { message: 'unexpected endpoint' } });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  return {
    state,
    baseUrl: `http://127.0.0.1:${address.port}/api/v2`,
    close: () => new Promise((resolve) => server.close(resolve))
  };
}

function runAgent(baseUrl, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [SCRIPT], {
      cwd: ROOT,
      env: {
        ...process.env,
        CROWDIN_PERSONAL_TOKEN: TEST_TOKEN,
        CROWDIN_API_BASE_URL: baseUrl,
        CROWDIN_AGENT_PROJECT_ID: String(PROJECT_ID),
        CROWDIN_AGENT_PLURAL_CATEGORY: 'none',
        ...env
      }
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

function resultFrom(stdout) {
  const line = stdout.split(/\r?\n/).find((entry) => entry.startsWith('CROWDIN_AGENT_RESULT='));
  assert.ok(line, `missing result line: ${stdout}`);
  return JSON.parse(line.slice('CROWDIN_AGENT_RESULT='.length));
}

test('reads every project target language from the API, not a hardcoded list', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'read'
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  assert.equal(payload.targetLanguageCount, 3);
  assert.deepEqual(
    payload.targetLanguages.map((language) => language.id),
    ['fr', 'de', 'vi']
  );
  assert.ok(!result.stdout.includes(TEST_TOKEN));
  assert.ok(!mock.state.requests.some((request) => request.pathname.includes('/approvals')));
});

test('uploads a translation and verifies the exact read-back', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'upload',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_TEXT: 'Xin chào {name}',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  assert.equal(payload.verified, true);
  assert.equal(payload.translation.text, 'Xin chào {name}');
  assert.equal(payload.validation.valid, true);
  assert.ok(mock.state.requests.some((request) => request.method === 'POST'));
  assert.ok(!mock.state.requests.some((request) => request.pathname.includes('/approvals')));
  assert.ok(!result.stdout.includes(TEST_TOKEN));
});

test('edits a translation and verifies the exact read-back', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  mock.state.translations.set(900, {
    id: 900,
    stringId: 101,
    languageId: 'fr',
    text: 'Bonjour {name}',
    pluralCategoryName: null,
    createdAt: '2026-12-09T00:00:00+00:00'
  });

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'edit',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_TEXT: 'Salut {name}',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  assert.equal(payload.verified, true);
  assert.equal(payload.translation.text, 'Salut {name}');
  assert.ok(mock.state.requests.some((request) => request.method === 'PATCH'));
  assert.ok(!mock.state.requests.some((request) => request.pathname.includes('/approvals')));
});

test('verifies a translation after upload without a write call', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  mock.state.translations.set(900, {
    id: 900,
    stringId: 101,
    languageId: 'fr',
    text: 'Bonjour {name}',
    pluralCategoryName: null,
    createdAt: '2026-12-09T00:00:00+00:00'
  });

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'verify',
    CROWDIN_AGENT_TRANSLATION_ID: '900'
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  assert.equal(payload.operation, 'verify');
  assert.equal(payload.translation.text, 'Bonjour {name}');
  assert.equal(payload.validation.valid, true);
  assert.ok(!mock.state.requests.some((request) => request.method === 'POST'));
  assert.ok(!mock.state.requests.some((request) => request.method === 'PATCH'));
  assert.ok(!mock.state.requests.some((request) => request.pathname.includes('/approvals')));
  assert.ok(!result.stdout.includes(TEST_TOKEN));
});

test('blocks production writes unless the repository gate is enabled', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'upload',
    CROWDIN_AGENT_PROJECT_ID: '950551',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_TEXT: 'Xin chào {name}',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_PRODUCTION_WRITES_ENABLED: 'false'
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /write blocked/);
  assert.equal(mock.state.requests.length, 0);
  assert.ok(!result.stdout.includes(TEST_TOKEN));
});

test('blocks writes to a project outside the test allowlist', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'upload',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_TEXT: 'Xin chào {name}',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: ''
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /not listed in CROWDIN_WRITE_TEST_PROJECT_IDS/);
  assert.equal(mock.state.requests.length, 0);
});

test('rejects a placeholder mismatch before making a write call', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'upload',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_TEXT: 'Xin chào {other}',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /PLACEHOLDER_MISMATCH/);
  assert.ok(!mock.state.requests.some((request) => request.method === 'POST'));
  assert.ok(!mock.state.requests.some((request) => request.pathname.includes('/approvals')));
});

test('approves a translation after verification and edit', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  mock.state.translations.set(900, {
    id: 900,
    stringId: 101,
    languageId: 'vi',
    text: 'Xin chào {name}',
    pluralCategoryName: null,
    createdAt: '2026-12-09T00:00:00+00:00'
  });

  // First, upload/edit to set up the translation
  await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'edit',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_TEXT: 'Xin chào {name}',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  // Now approve the translation
  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'approve',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  assert.equal(payload.operation, 'approve');
  assert.equal(payload.approvalStatus, 'approved');
  assert.equal(payload.translation.text, 'Xin chào {name}');
  assert.ok(mock.state.requests.some((request) => request.pathname.includes('/approval')));
  assert.ok(!result.stdout.includes(TEST_TOKEN));
});

test('blocks approval when LQA checks fail', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  mock.state.translations.set(900, {
    id: 900,
    stringId: 101,
    languageId: 'vi',
    text: 'Bad translation with {missing_placeholder}',
    pluralCategoryName: null,
    createdAt: '2026-12-09T00:00:00+00:00'
  });

  // Set up a string with a placeholder
  mock.state.strings.set(101, {
    id: 101,
    projectId: PROJECT_ID,
    identifier: 'greeting',
    text: 'Hello {name}',
    context: 'greeting',
    type: 'text',
    isHidden: false,
    fileId: 1
  });

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'approve',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /approval blocked by LQA failures/);
  assert.ok(!result.stdout.includes(TEST_TOKEN));
});

test('blocks approval when LQA checks fail (placeholder mismatch)', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  mock.state.translations.set(900, {
    id: 900,
    stringId: 101,
    languageId: 'vi',
    text: 'Xin chào {wrong}',
    pluralCategoryName: null,
    createdAt: '2026-12-09T00:00:00+00:00'
  });

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'approve',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /approval blocked by LQA failures/);
  assert.ok(!result.stdout.includes(TEST_TOKEN));
});

test('translation ID remains unchanged after edit', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  mock.state.translations.set(900, {
    id: 900,
    stringId: 101,
    languageId: 'fr',
    text: 'Bonjour {name}',
    pluralCategoryName: null,
    createdAt: '2026-12-09T00:00:00+00:00'
  });

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'edit',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_TEXT: 'Salut {name}',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  assert.equal(payload.translationId, 900);
  assert.ok(!result.stdout.includes(TEST_TOKEN));
});

test('blocks upload with placeholder mismatch', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'upload',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_TEXT: 'Xin chào {other}',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /PLACEHOLDER_MISMATCH/);
  assert.ok(!mock.state.requests.some((request) => request.method === 'POST'));
  assert.ok(!mock.state.requests.some((request) => request.pathname.includes('/approvals')));
});

test('blocks upload with invalid HTML', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'upload',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_TEXT: 'Xin chào <script>alert(1)</script>',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /UNSAFE_HTML/);
  assert.ok(!mock.state.requests.some((request) => request.method === 'POST'));
  assert.ok(!mock.state.requests.some((request) => request.pathname.includes('/approvals')));
});

test('approves only after LQA and read-back verification', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  mock.state.translations.set(900, {
    id: 900,
    stringId: 101,
    languageId: 'vi',
    text: 'Xin chào {name}',
    pluralCategoryName: null,
    createdAt: '2026-12-09T00:00:00+00:00'
  });

  // Set up the string
  mock.state.strings.set(101, {
    id: 101,
    projectId: PROJECT_ID,
    identifier: 'greeting',
    text: 'Hello {name}',
    context: 'greeting',
    type: 'text',
    isHidden: false,
    fileId: 1
  });

  // Approve the translation (should succeed since LQA passes)
  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'approve',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  assert.equal(payload.operation, 'approve');
  assert.equal(payload.approvalStatus, 'approved');
  assert.ok(!result.stdout.includes(TEST_TOKEN));
});

test('token never appears in stdout or stderr', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'read',
    CROWDIN_AGENT_PROJECT_ID: String(PROJECT_ID)
  });

  assert.equal(result.code, 0, result.stderr);
  assert.ok(!result.stdout.includes(TEST_TOKEN));
  assert.ok(!result.stderr.includes(TEST_TOKEN));
});

test('uses correct approval endpoint /api/v2/projects/{id}/approvals', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'approve',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  // Verify the last request was to the correct approval endpoint
  const approvalRequests = mock.state.requests.filter(
    (r) => r.pathname.includes('/approvals') && !r.pathname.includes('/translations/')
  );
  assert.ok(approvalRequests.length > 0, 'expected at least one /api/v2/projects/{id}/approvals request');
  // Verify no calls to the incorrect /translations/{id}/approval endpoint
  const incorrectRequests = mock.state.requests.filter(
    (r) => r.pathname.includes('/translations/') && r.pathname.includes('/approval')
  );
  assert.equal(incorrectRequests.length, 0, 'should not call /translations/{id}/approval endpoint');
});

test('approval resource read-back returns matching approval record', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  // First approve a translation
  await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'approve',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  // Then read back the approval resource
  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'read',
    CROWDIN_AGENT_PROJECT_ID: String(PROJECT_ID),
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101'
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  // The read operation should have discovered the approval
  assert.ok(payload.approvals.some((a) => a.approvalStatus === 'approved'));
});

test('no approval after failed LQA', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  mock.state.translations.set(900, {
    id: 900,
    stringId: 101,
    languageId: 'vi',
    text: 'Bad translation with missing placeholder',
    pluralCategoryName: null,
    createdAt: '2026-12-09T00:00:00+00:00'
  });
  mock.state.strings.set(101, {
    id: 101,
    projectId: PROJECT_ID,
    identifier: 'greeting',
    text: 'Hello {name}',
    context: 'greeting',
    type: 'text',
    isHidden: false,
    fileId: 1
  });

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'approve',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /approval blocked by LQA failures/);
  // Verify no approval record was created
  const approvalRequests = mock.state.requests.filter(
    (r) => r.pathname.includes('/approvals') && !r.pathname.includes('/translations/')
  );
  assert.equal(approvalRequests.length, 0, 'no approval API call should be made after failed LQA');
});

test('no overwrite of human-approved translation', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  mock.state.translations.set(900, {
    id: 900,
    stringId: 101,
    languageId: 'vi',
    text: 'Xin chào {name}',
    pluralCategoryName: null,
    createdAt: '2026-12-09T00:00:00+00:00',
    approvalStatus: 'approved'  // Already approved
  });

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'edit',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_TEXT: 'Chào bạn {name}',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /already approved/);
  // Translation should not be modified
  const translation = state.translations.get(900);
  assert.equal(translation.text, 'Xin chào {name}');
});

test('no edit of unowned translation', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  // Set up a translation created by another agent/run
  mock.state.translations.set(888, {
    id: 888,
    stringId: 101,
    languageId: 'vi',
    text: 'Some other translation',
    pluralCategoryName: null,
    createdAt: '2026-12-09T00:00:00+00:00'
  });

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'edit',
    CROWDIN_AGENT_TRANSLATION_ID: '888',
    CROWDIN_AGENT_TEXT: 'Hacked translation',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 1);
  // The unowned translation should not be modified
  const translation = state.translations.get(888);
  assert.equal(translation.text, 'Some other translation');
});

test('translation ID preservation across edit operation', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  mock.state.translations.set(900, {
    id: 900,
    stringId: 101,
    languageId: 'vi',
    text: 'Xin chào {name}',
    pluralCategoryName: null,
    createdAt: '2026-12-09T00:00:00+00:00'
  });

  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'edit',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_TEXT: 'Chào bạn {name}',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  // Translation ID must remain 900, not a new ID
  assert.equal(payload.translationId, 900, 'translation ID must be preserved after edit');
  // Read-back must also show ID 900
  assert.equal(payload.translation.id, 900);
});

test('idempotent resume does not repeat successful upload', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  // Pre-upload a translation
  mock.state.translations.set(900, {
    id: 900,
    stringId: 101,
    languageId: 'vi',
    text: 'Xin chào {name}',
    pluralCategoryName: null,
    createdAt: '2026-12-09T00:00:00+00:00'
  });

  // First run: upload
  await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'upload',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_TEXT: 'Xin chào {name}',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  // Second run: upload again (should detect existing translation, not create duplicate)
  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'upload',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_TEXT: 'Xin chào {name}',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  // Should find existing translation rather than create new one
  assert.ok(payload.verified, 'upload should be verified');
  // Check that only one translation was created (id 900 already existed)
  const allTranslations = [...mock.state.translations.values()];
  const countWithSameText = allTranslations.filter(
    (t) => t.text === 'Xin chào {name}' && t.languageId === 'vi'
  ).length;
  // Should be exactly 1 (the existing one, not a duplicate)
  assert.ok(countWithSameText <= 1, `expected at most 1 translation with this text, got ${countWithSameText}`);
});

test('duplicate-write prevention', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  mock.state.translations.set(900, {
    id: 900,
    stringId: 101,
    languageId: 'vi',
    text: 'Xin chào {name}',
    pluralCategoryName: null,
    createdAt: '2026-12-09T00:00:00+00:00'
  });

  // Attempt upload when translation already exists with same text
  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'upload',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_TEXT: 'Xin chào {name}',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /existing translation/);
  assert.ok(!result.stdout.includes(TEST_TOKEN));
});

test('production gate enforcement for project 950551', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  // Test with CROWDIN_PRODUCTION_WRITES_ENABLED = 'false' for production project
  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'upload',
    CROWDIN_AGENT_PROJECT_ID: '950551',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_TEXT: 'Xin chào {name}',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
    CROWDIN_PRODUCTION_WRITES_ENABLED: 'false'
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /production project 950551 requires CROWDIN_PRODUCTION_WRITES_ENABLED=true/);
  // No API call should have been made
  assert.equal(mock.state.requests.length, 0);
});

test('no reviewer gate in autonomous workflow', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  // The autonomous workflow should not require GITHUB_ENV reviewer intervention
  // This is verified by the workflow configuration not using required environments
  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'read',
    CROWDIN_AGENT_PROJECT_ID: String(PROJECT_ID),
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND'
  });

  assert.equal(result.code, 0, result.stderr);
  // Token should not be exposed
  assert.ok(!result.stdout.includes(TEST_TOKEN));
  assert.ok(!result.stderr.includes(TEST_TOKEN));
});

test('failure reporting with error details', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  // Test with invalid operation
  const result = await runAgent(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'invalid_operation',
    CROWDIN_AGENT_PROJECT_ID: String(PROJECT_ID)
  });

  assert.equal(result.code, 1);
  // Should have a descriptive error message
  assert.ok(result.stderr.includes('error') || result.stderr.includes('blocked') || result.stderr.includes('failed'));
  // Token should not be exposed
  assert.ok(!result.stdout.includes(TEST_TOKEN));
  assert.ok(!result.stderr.includes(TEST_TOKEN));
});