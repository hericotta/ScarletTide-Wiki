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
      return json(res, 500, { error: { message: 'approval endpoint must not be called' } });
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

    const stringMatch = url.pathname.match(
      new RegExp(`^/api/v2/projects/${PROJECT_ID}/strings/(\\d+)$`)
    );
    if (req.method === 'GET' && stringMatch) {
      const stringId = Number(stringMatch[1]);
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

    const translationMatch = url.pathname.match(
      new RegExp(`^/api/v2/projects/${PROJECT_ID}/translations/(\\d+)$`)
    );
    if (req.method === 'GET' && translationMatch) {
      const translation = state.translations.get(Number(translationMatch[1]));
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
