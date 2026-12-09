import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts/crowdin/autonomous-pipeline.mjs');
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

async function startMock(options = {}) {
  const state = {
    requests: [],
    nextTranslationId: 900,
    nextApprovalId: 1,
    omitTranslationAssociations: options.omitTranslationAssociations ?? true,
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
          identifier: 'ArmorStoreLevel5',
          text: '需首先拥有一个至少5级的装配店',
          context: ' -> ArmorStoreLevel5',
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
      ],
      [
        103,
        {
          id: 103,
          projectId: PROJECT_ID,
          identifier: 'greeting',
          text: 'Hello {name}',
          context: 'greeting',
          type: 'text',
          isHidden: false,
          fileId: 1
        }
      ]
    ]),
    translations: new Map(),
    approvals: new Map()
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    state.requests.push({ method: req.method, pathname: url.pathname, search: url.search });

    if (req.method === 'GET' && url.pathname === `/api/v2/projects/${PROJECT_ID}`) {
      return json(res, 200, { data: state.project });
    }

    if (req.method === 'GET' && url.pathname === '/api/v2/languages') {
      return json(res, 200, {
        data: [
          { data: { id: 'fr', name: 'French', locale: 'fr-FR', textDirection: 'ltr' } },
          { data: { id: 'de', name: 'German', locale: 'de-DE', textDirection: 'ltr' } },
          { data: { id: 'vi', name: 'Vietnamese', locale: 'vi-VN', textDirection: 'ltr' } }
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
            data: {
              languageId: 'fr',
              translationProgress: 10,
              approvalProgress: 5,
              words: { total: 20, translated: 2 },
              phrases: { total: 10, translated: 1 }
            }
          },
          {
            data: {
              languageId: 'de',
              translationProgress: 20,
              approvalProgress: 10,
              words: { total: 20, translated: 4 },
              phrases: { total: 10, translated: 2 }
            }
          },
          {
            data: {
              languageId: 'vi',
              translationProgress: 30,
              approvalProgress: 15,
              words: { total: 20, translated: 6 },
              phrases: { total: 10, translated: 3 }
            }
          }
        ],
        pagination: { offset: 0, limit: 500, total: 3 }
      });
    }

    const stringMatch = url.pathname.match(
      new RegExp(`^/api/v2/projects/${PROJECT_ID}/strings/(\\d+)$`)
    );
    if (req.method === 'GET' && stringMatch) {
      const string = state.strings.get(Number(stringMatch[1]));
      return string
        ? json(res, 200, { data: string })
        : json(res, 404, { error: { message: 'not found' } });
    }

    if (
      req.method === 'GET' &&
      url.pathname === `/api/v2/projects/${PROJECT_ID}/translations`
    ) {
      const languageId = url.searchParams.get('languageId');
      const stringId = url.searchParams.get('stringId');
      const matches = [...state.translations.values()].filter(
        (translation) =>
          (!languageId || translation.languageId === languageId) &&
          (!stringId || String(translation.stringId) === stringId)
      );
      const items = matches.map((translation) => {
        const item = { ...translation };
        if (state.omitTranslationAssociations) {
          delete item.stringId;
          delete item.languageId;
          delete item.approvalStatus;
        }
        return { data: item };
      });
      return json(res, 200, {
        data: items,
        pagination: { offset: 0, limit: 500, total: items.length }
      });
    }

    const translationMatch = url.pathname.match(
      new RegExp(`^/api/v2/projects/${PROJECT_ID}/translations/(\\d+)$`)
    );
    if (req.method === 'GET' && translationMatch) {
      const translation = state.translations.get(Number(translationMatch[1]));
      if (!translation) return json(res, 404, { error: { message: 'not found' } });
      const item = { ...translation };
      delete item.stringId;
      delete item.languageId;
      delete item.approvalStatus;
      return json(res, 200, { data: item });
    }

    if (
      req.method === 'POST' &&
      url.pathname === `/api/v2/projects/${PROJECT_ID}/translations`
    ) {
      const body = await readJson(req);
      const translation = {
        id: state.nextTranslationId++,
        stringId: body.stringId,
        languageId: body.languageId,
        text: body.text,
        pluralCategoryName: body.pluralCategoryName ?? null,
        createdAt: '2026-12-09T00:00:00+00:00',
        approvalStatus: null
      };
      state.translations.set(translation.id, translation);
      const item = { ...translation };
      delete item.stringId;
      delete item.languageId;
      delete item.approvalStatus;
      return json(res, 201, { data: item });
    }

    if (
      req.method === 'PATCH' &&
      url.pathname === `/api/v2/projects/${PROJECT_ID}/translations`
    ) {
      const operations = await readJson(req);
      const updated = [];
      for (const operation of operations) {
        const id = Number(String(operation.path).replace(/^\//, ''));
        const translation = state.translations.get(id);
        if (!translation) return json(res, 404, { error: { message: 'not found' } });
        translation.text = operation.value.text;
        updated.push(translation);
      }
      return json(res, 200, {
        data: updated.map((translation) => {
          const item = { ...translation };
          delete item.stringId;
          delete item.languageId;
          delete item.approvalStatus;
          return { data: item };
        })
      });
    }

    if (
      req.method === 'GET' &&
      url.pathname === `/api/v2/projects/${PROJECT_ID}/approvals`
    ) {
      const languageId = url.searchParams.get('languageId');
      const stringId = url.searchParams.get('stringId');
      const matches = [...state.approvals.values()].filter(
        (approval) =>
          (!languageId || approval.languageId === languageId) &&
          (!stringId || String(approval.stringId) === stringId)
      );
      return json(res, 200, {
        data: matches.map((approval) => {
          const item = { ...approval };
          delete item.stringId;
          delete item.languageId;
          delete item.approvalStatus;
          return { data: item };
        }),
        pagination: { offset: 0, limit: 500, total: matches.length }
      });
    }

    if (
      req.method === 'POST' &&
      url.pathname === `/api/v2/projects/${PROJECT_ID}/approvals`
    ) {
      const body = await readJson(req);
      const translation = state.translations.get(Number(body.translationId));
      if (!translation) {
        return json(res, 404, { error: { message: 'translation not found' } });
      }
      const approval = {
        id: state.nextApprovalId++,
        translationId: translation.id,
        stringId: translation.stringId,
        languageId: translation.languageId,
        createdAt: '2026-12-10T00:00:00+00:00'
      };
      state.approvals.set(approval.id, approval);
      return json(res, 201, {
        data: {
          id: approval.id,
          translationId: approval.translationId,
          createdAt: approval.createdAt
        }
      });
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

function runPipeline(baseUrl, env = {}) {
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
  const line = stdout
    .split(/\r?\n/)
    .find((entry) => entry.startsWith('CROWDIN_AGENT_RESULT='));
  assert.ok(line, `missing result line: ${stdout}`);
  return JSON.parse(line.slice('CROWDIN_AGENT_RESULT='.length));
}

function seedTranslation(mock, overrides = {}) {
  const translation = {
    id: 900,
    stringId: 103,
    languageId: 'vi',
    text: 'Xin chào {name}',
    pluralCategoryName: null,
    createdAt: '2026-12-09T00:00:00+00:00',
    approvalStatus: null,
    ...overrides
  };
  mock.state.translations.set(translation.id, translation);
  return translation;
}

function seedApproval(mock, approval = {}) {
  const record = {
    id: mock.state.nextApprovalId++,
    translationId: 900,
    stringId: 103,
    languageId: 'vi',
    createdAt: '2026-12-10T00:00:00+00:00',
    ...approval
  };
  mock.state.approvals.set(record.id, record);
  return record;
}

const WRITE_ENV = {
  CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND',
  CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
};

test('read discovers project languages, the source string and existing records', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  seedTranslation(mock, { id: 900, text: 'Trước tiên, bạn cần phải sở hữu một Xưởng Lắp Ráp đạt ít nhất cấp 5', stringId: 101 });

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'read',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi'
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  assert.equal(payload.operation, 'read');
  assert.equal(payload.targetLanguageCount, 3);
  assert.deepEqual(payload.targetLanguages.map((language) => language.id), ['fr', 'de', 'vi']);
  assert.equal(payload.string.identifier, 'ArmorStoreLevel5');
  assert.equal(payload.string.text, '需首先拥有一个至少5级的装配店');
  assert.equal(payload.translations.length, 1);
  assert.equal(payload.translations[0].id, 900);
  assert.equal(payload.approvals.length, 0);
  assert.ok(!mock.state.requests.some((request) => request.method === 'POST'));
  assert.ok(!result.stdout.includes(TEST_TOKEN));
  assert.ok(!result.stderr.includes(TEST_TOKEN));
});

test('upload creates a translation and verifies the exact read-back', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'upload',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '103',
    CROWDIN_AGENT_TEXT: 'Xin chào {name}',
    ...WRITE_ENV
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  assert.equal(payload.operation, 'upload');
  assert.equal(payload.verified, true);
  assert.equal(payload.translation.text, 'Xin chào {name}');
  assert.equal(payload.validation.valid, true);
  assert.ok(mock.state.requests.some((request) => request.method === 'POST'));
  assert.ok(
    !mock.state.requests.some(
      (request) => request.pathname.includes('/approvals') && request.method === 'POST'
    )
  );
  assert.ok(!result.stdout.includes(TEST_TOKEN));
});

test('upload reuses an identical unapproved draft instead of duplicating it', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  seedTranslation(mock);

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'upload',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '103',
    CROWDIN_AGENT_TEXT: 'Xin chào {name}',
    ...WRITE_ENV
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  assert.equal(payload.reused, true);
  assert.equal(payload.translationId, 900);
  assert.ok(!mock.state.requests.some((request) => request.method === 'POST'));
});

test('upload refuses to replace a translation with an approval resource', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  seedTranslation(mock);
  seedApproval(mock);

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'upload',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '103',
    CROWDIN_AGENT_TEXT: 'Chào bạn {name}',
    ...WRITE_ENV
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /already approved/);
  assert.ok(!mock.state.requests.some((request) => request.method === 'POST'));
});

test('production writes are blocked before any API call without the gate', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'upload',
    CROWDIN_AGENT_PROJECT_ID: '950551',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '103',
    CROWDIN_AGENT_TEXT: 'Xin chào {name}',
    CROWDIN_AGENT_CONFIRM: 'I_UNDERSTAND'
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /write blocked/);
  assert.equal(mock.state.requests.length, 0);
});

test('writes require explicit confirmation', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'upload',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '103',
    CROWDIN_AGENT_TEXT: 'Xin chào {name}',
    CROWDIN_WRITE_TEST_PROJECT_IDS: String(PROJECT_ID)
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /I_UNDERSTAND/);
  assert.equal(mock.state.requests.length, 0);
});

test('placeholder mismatches are rejected before writing', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'upload',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '103',
    CROWDIN_AGENT_TEXT: 'Xin chào {other}',
    ...WRITE_ENV
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /PLACEHOLDER_MISMATCH/);
  assert.ok(!mock.state.requests.some((request) => request.method === 'POST'));
});

test('edit revises the draft while preserving the translation id', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  seedTranslation(mock, { text: 'Bonjour {name}' });

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'edit',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_STRING_ID: '103',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_TEXT: 'Salut {name}',
    ...WRITE_ENV
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  assert.equal(payload.operation, 'edit');
  assert.equal(payload.translationId, 900);
  assert.equal(payload.idPreserved, true);
  assert.equal(payload.verified, true);
  assert.equal(payload.translation.text, 'Salut {name}');
  assert.equal(mock.state.translations.get(900).text, 'Salut {name}');
  assert.ok(mock.state.requests.some((request) => request.method === 'PATCH'));
});

test('edit refuses to touch a translation with an approval resource', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  seedTranslation(mock);
  seedApproval(mock);

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'edit',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_STRING_ID: '103',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_TEXT: 'Salut {name}',
    ...WRITE_ENV
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /already approved/);
  assert.ok(!mock.state.requests.some((request) => request.method === 'PATCH'));
});

test('verify-after-edit proves text and id stability', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  seedTranslation(mock, { text: 'Salut {name}' });

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'verify-after-edit',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_STRING_ID: '103',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_TEXT: 'Salut {name}'
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  assert.equal(payload.operation, 'verify-after-edit');
  assert.equal(payload.idPreserved, true);
  assert.equal(payload.translation.id, 900);
});

test('lqa blocks a placeholder mismatch without calling approvals', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  seedTranslation(mock, { text: 'Xin chào {other}' });

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'lqa',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_STRING_ID: '103',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi'
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /LQA failed/);
  assert.match(result.stderr, /PLACEHOLDER_MISMATCH/);
  assert.ok(
    !mock.state.requests.some(
      (request) => request.pathname.includes('/approvals') && request.method === 'POST'
    )
  );
});

test('approve posts to the approvals endpoint and verifies the record', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  seedTranslation(mock);

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'approve',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_STRING_ID: '103',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    ...WRITE_ENV
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  assert.equal(payload.operation, 'approve');
  assert.equal(payload.approvalStatus, 'approved');
  assert.equal(payload.approvalStatusSource, 'approval-resource');
  assert.ok(payload.approval.id >= 1);
  assert.ok(
    mock.state.requests.some(
      (request) => request.method === 'POST' && request.pathname.endsWith('/approvals')
    )
  );
  assert.equal(mock.state.approvals.size, 1);
});

test('approve is blocked by LQA failures', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  seedTranslation(mock, { text: 'Xin chào {other}' });

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'approve',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_STRING_ID: '103',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    ...WRITE_ENV
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /approval blocked by LQA failures/);
  assert.ok(
    !mock.state.requests.some(
      (request) => request.method === 'POST' && request.pathname.endsWith('/approvals')
    )
  );
});

test('approve refuses to overwrite another approved translation', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  seedApproval(mock, { id: 1, translationId: 899 });
  seedTranslation(mock, { id: 900 });

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'approve',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_STRING_ID: '103',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    ...WRITE_ENV
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /already approved/);
  assert.ok(
    !mock.state.requests.some(
      (request) => request.method === 'POST' && request.pathname.endsWith('/approvals')
    )
  );
});

test('final-read fails when the approval record is missing', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  seedTranslation(mock);

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'final-read',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_STRING_ID: '103',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi'
  });

  assert.equal(result.code, 1);
  assert.match(result.stderr, /no approval record/);
});

test('final-read succeeds when an approval resource exists without a status field', async (t) => {
  const mock = await startMock();
  t.after(mock.close);
  seedTranslation(mock);
  seedApproval(mock);

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'final-read',
    CROWDIN_AGENT_TRANSLATION_ID: '900',
    CROWDIN_AGENT_STRING_ID: '103',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi'
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  assert.equal(payload.operation, 'final-read');
  assert.equal(payload.approvalStatus, 'approved');
  assert.equal(payload.approvalStatusSource, 'approval-resource');
  assert.equal(payload.approval.translationId, 900);
  assert.equal(payload.approval.approved, true);
});

test('full-pipeline executes all eight stages and preserves the translation id', async (t) => {
  const mock = await startMock();
  t.after(mock.close);

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'full-pipeline',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi',
    CROWDIN_AGENT_STRING_ID: '103',
    CROWDIN_AGENT_TEXT: 'Xin chào {name}',
    CROWDIN_AGENT_FINAL_TEXT: 'Chào bạn {name}',
    ...WRITE_ENV
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  assert.equal(payload.operation, 'full-pipeline');
  assert.equal(payload.stepCount, 8);
  assert.equal(payload.success, true);
  assert.equal(payload.finalText, 'Chào bạn {name}');
  assert.equal(payload.translation.text, 'Chào bạn {name}');
  assert.equal(payload.approvalStatus, 'approved');
  assert.equal(payload.approvalStatusSource, 'approval-resource');
  assert.equal(mock.state.translations.get(payload.translationId).text, 'Chào bạn {name}');
  assert.equal(mock.state.approvals.size, 1);

  const methods = mock.state.requests.map((request) => `${request.method} ${request.pathname}`);
  assert.ok(methods.some((entry) => entry === `POST /api/v2/projects/${PROJECT_ID}/translations`));
  assert.ok(methods.some((entry) => entry === `PATCH /api/v2/projects/${PROJECT_ID}/translations`));
  assert.ok(methods.some((entry) => entry === `POST /api/v2/projects/${PROJECT_ID}/approvals`));
  assert.ok(methods.some((entry) => entry === `GET /api/v2/projects/${PROJECT_ID}/approvals`));
  assert.ok(!result.stdout.includes(TEST_TOKEN));
  assert.ok(!result.stderr.includes(TEST_TOKEN));
});

test('translation list without association fields is mapped from the query', async (t) => {
  const mock = await startMock({ omitTranslationAssociations: true });
  t.after(mock.close);
  seedTranslation(mock, { id: 900, stringId: 101, text: 'Bản dịch' });

  const result = await runPipeline(mock.baseUrl, {
    CROWDIN_AGENT_OPERATION: 'read',
    CROWDIN_AGENT_STRING_ID: '101',
    CROWDIN_AGENT_LANGUAGE_ID: 'vi'
  });

  assert.equal(result.code, 0, result.stderr);
  const payload = resultFrom(result.stdout);
  assert.equal(payload.translations.length, 1);
  assert.equal(payload.translations[0].stringId, 101);
  assert.equal(payload.translations[0].languageId, 'vi');
});
