#!/usr/bin/env node
/**
 * Execute one allow-listed Crowdin operation from the protected GitHub Actions
 * workflow. This script never prints the Crowdin token and never calls approval,
 * project-settings, source-write, or delete endpoints.
 *
 * Inputs (environment variables):
 *   CROWDIN_PERSONAL_TOKEN             Crowdin PAT injected by GitHub Actions
 *   CROWDIN_AGENT_OPERATION            read | upload | edit | verify
 *   CROWDIN_AGENT_PROJECT_ID           Crowdin project id
 *   CROWDIN_AGENT_LANGUAGE_ID          target language id
 *   CROWDIN_AGENT_STRING_ID            source string id
 *   CROWDIN_AGENT_TRANSLATION_ID       translation id for edit/verify
 *   CROWDIN_AGENT_PLURAL_CATEGORY      zero|one|two|few|many|other|none
 *   CROWDIN_AGENT_TEXT                 translation text for upload/edit
 *   CROWDIN_AGENT_CONFIRM              must be I_UNDERSTAND for writes
 *   CROWDIN_PRODUCTION_WRITES_ENABLED  must be true for project 950551 writes
 *   CROWDIN_WRITE_TEST_PROJECT_IDS     comma/space separated write-test project ids
 *
 * The only output used by the workflow is a single safe JSON line:
 *   CROWDIN_AGENT_RESULT={...}
 */
import { extractHtmlTags, validateValue } from './validate-translations.mjs';

const API_BASE = (process.env.CROWDIN_API_BASE_URL || 'https://api.crowdin.com/api/v2').replace(/\/+$/, '');
const TOKEN = process.env.CROWDIN_PERSONAL_TOKEN || '';
const OPERATION = String(process.env.CROWDIN_AGENT_OPERATION || '').trim();
const PROJECT_ID = String(process.env.CROWDIN_AGENT_PROJECT_ID || '').trim();
const LANGUAGE_ID = String(process.env.CROWDIN_AGENT_LANGUAGE_ID || '').trim();
const STRING_ID = String(process.env.CROWDIN_AGENT_STRING_ID || '').trim();
const TRANSLATION_ID = String(process.env.CROWDIN_AGENT_TRANSLATION_ID || '').trim();
const RAW_PLURAL_CATEGORY = String(process.env.CROWDIN_AGENT_PLURAL_CATEGORY || 'none').trim();
const PLURAL_CATEGORY = RAW_PLURAL_CATEGORY === 'none' ? '' : RAW_PLURAL_CATEGORY;
const TEXT = process.env.CROWDIN_AGENT_TEXT ?? '';
const CONFIRM = String(process.env.CROWDIN_AGENT_CONFIRM || '').trim();
const PRODUCTION_WRITES_ENABLED = String(process.env.CROWDIN_PRODUCTION_WRITES_ENABLED || '').trim();
const TEST_PROJECT_IDS = String(process.env.CROWDIN_WRITE_TEST_PROJECT_IDS || '')
  .split(/[\s,]+/)
  .map((value) => value.trim())
  .filter(Boolean);

const OPERATIONS = new Set(['read', 'upload', 'edit', 'verify']);
const PLURAL_CATEGORIES = new Set(['', 'zero', 'one', 'two', 'few', 'many', 'other']);
const MAX_TEXT_LENGTH = 20000;
const PRODUCTION_PROJECT_ID = '950551';

function fail(message) {
  throw new Error(message);
}

function requireNumeric(value, name) {
  if (!/^\d+$/.test(value) || Number(value) <= 0) {
    fail(`${name} must be a positive integer`);
  }
  return value;
}

function requireLanguage(value, name) {
  if (!/^[A-Za-z0-9-]+$/.test(value)) {
    fail(`${name} must be a Crowdin language id`);
  }
  return value;
}

async function api(pathname, { method = 'GET', body } = {}) {
  if (!TOKEN) fail('CROWDIN_PERSONAL_TOKEN is not available');

  const response = await fetch(`${API_BASE}${pathname}`, {
    method,
    headers: {
      authorization: `Bearer ${TOKEN}`,
      accept: 'application/json',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      'user-agent': 'ZeroERA-Crowdin-Agent'
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });

  const raw = await response.text();
  let payload = null;
  if (raw) {
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const message =
      payload?.error?.message ||
      payload?.errors?.[0]?.error?.message ||
      'request failed';
    fail(`Crowdin API ${method} ${pathname.split('?')[0]} returned HTTP ${response.status}: ${message}`);
  }

  return payload;
}

function unwrap(payload) {
  return payload?.data ?? payload;
}

function listItems(payload) {
  return (payload?.data ?? []).map((item) => item?.data ?? item).filter(Boolean);
}

async function listAll(pathname) {
  const items = [];
  let offset = 0;
  const separator = pathname.includes('?') ? '&' : '?';
  for (;;) {
    const payload = await api(`${pathname}${separator}limit=500&offset=${offset}`);
    const page = listItems(payload);
    items.push(...page);
    const total = payload?.pagination?.total ?? items.length;
    offset += page.length;
    if (page.length === 0 || offset >= total) break;
  }
  return items;
}

async function getProject() {
  return unwrap(await api(`/projects/${PROJECT_ID}`));
}

function targetLanguages(project) {
  const ids = Array.isArray(project?.targetLanguageIds)
    ? [...new Set(project.targetLanguageIds.map((value) => String(value).trim()).filter(Boolean))]
    : [];
  if (ids.length === 0) fail('project has no enabled target languages');
  return ids;
}

function ensureTargetLanguage(project, languageId) {
  requireLanguage(languageId, 'language id');
  const targets = targetLanguages(project);
  if (!targets.includes(languageId)) {
    fail(`language ${languageId} is not an enabled target language of project ${PROJECT_ID}`);
  }
  return targets;
}

async function getString(stringId) {
  return unwrap(await api(`/projects/${PROJECT_ID}/strings/${stringId}`));
}

async function getTranslation(translationId) {
  const translation = unwrap(await api(`/projects/${PROJECT_ID}/translations/${translationId}`));
  if (!translation || !translation.id) fail(`translation ${translationId} was not found`);
  return translation;
}

async function listTranslations(languageId, stringId) {
  const query = new URLSearchParams({ languageId, limit: '100' });
  if (stringId) query.set('stringId', stringId);
  return listItems(await api(`/projects/${PROJECT_ID}/translations?${query.toString()}`));
}

function projectView(project) {
  return {
    id: project?.id ?? Number(PROJECT_ID),
    identifier: project?.identifier ?? null,
    name: project?.name ?? null,
    sourceLanguageId: project?.sourceLanguageId ?? null,
    targetLanguageIds: targetLanguages(project)
  };
}

function languageView(id, language, progress) {
  const details = language ?? progress?.language ?? {};
  return {
    id,
    name: details.name ?? null,
    locale: details.locale ?? null,
    twoLettersCode: details.twoLettersCode ?? null,
    threeLettersCode: details.threeLettersCode ?? null,
    textDirection: details.textDirection ?? null,
    pluralCategoryNames: details.pluralCategoryNames ?? null,
    translationProgress: progress?.translationProgress ?? null,
    approvalProgress: progress?.approvalProgress ?? null,
    words: progress?.words ?? null,
    phrases: progress?.phrases ?? null
  };
}

function sourceView(string) {
  return {
    id: string?.id ?? null,
    identifier: string?.identifier ?? null,
    text: string?.text ?? null,
    context: string?.context ?? null,
    maxLength: string?.maxLength ?? null,
    type: string?.type ?? null,
    isHidden: string?.isHidden ?? null,
    fileId: string?.fileId ?? null
  };
}

function translationView(translation) {
  return {
    id: translation?.id ?? null,
    stringId: translation?.stringId ?? null,
    languageId: translation?.languageId ?? null,
    text: translation?.text ?? null,
    pluralCategoryName: translation?.pluralCategoryName ?? null,
    createdAt: translation?.createdAt ?? null
  };
}

function sourceTextFor(string, pluralCategory) {
  const value = string?.text;
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    if (!pluralCategory) {
      fail(`string ${string?.id ?? ''} has plural forms; plural_category is required`);
    }
    if (!Object.prototype.hasOwnProperty.call(value, pluralCategory)) {
      fail(`string ${string?.id ?? ''} has no plural category ${pluralCategory}`);
    }
    return String(value[pluralCategory]);
  }
  fail(`string ${string?.id ?? ''} has no source text`);
}

function validationIssues(sourceText, translatedText) {
  const result = validateValue(sourceText, translatedText);
  const issues = [...result.issues];
  const sourceTags = extractHtmlTags(sourceText);
  const targetTags = extractHtmlTags(translatedText);
  for (const tag of sourceTags) {
    if (!targetTags.includes(tag)) {
      issues.push({
        severity: 'error',
        code: 'MISSING_HTML_TAG',
        message: `translation is missing <${tag}>`
      });
    }
  }
  return issues;
}

function blockingIssues(issues) {
  return issues.filter(
    (item) => item.severity === 'error' || item.code === 'PLACEHOLDER_MISMATCH'
  );
}

function validateTranslation(sourceText, translatedText) {
  if (!translatedText.trim()) fail('translation text must not be empty');
  if (translatedText.length > MAX_TEXT_LENGTH) {
    fail(`translation text exceeds ${MAX_TEXT_LENGTH} characters`);
  }
  const issues = validationIssues(sourceText, translatedText);
  const blocking = blockingIssues(issues);
  if (blocking.length > 0) {
    fail(
      `translation failed validation: ${blocking
        .map((item) => `${item.code}: ${item.message}`)
        .join('; ')}`
    );
  }
  return {
    valid: true,
    issues
  };
}

function assertWriteAuthorized() {
  if (CONFIRM !== 'I_UNDERSTAND') {
    fail('write blocked: CROWDIN_AGENT_CONFIRM must be I_UNDERSTAND');
  }
  if (PROJECT_ID === PRODUCTION_PROJECT_ID) {
    if (PRODUCTION_WRITES_ENABLED !== 'true') {
      fail(
        'write blocked: production project 950551 requires CROWDIN_PRODUCTION_WRITES_ENABLED=true'
      );
    }
    return;
  }
  if (!TEST_PROJECT_IDS.includes(PROJECT_ID)) {
    fail(
      `write blocked: project ${PROJECT_ID} is not listed in CROWDIN_WRITE_TEST_PROJECT_IDS`
    );
  }
}

async function readOperation() {
  const [project, languages, progress] = await Promise.all([
    getProject(),
    listAll('/languages'),
    listAll(`/projects/${PROJECT_ID}/languages/progress`)
  ]);
  const targets = targetLanguages(project);
  const languageById = new Map(languages.map((language) => [String(language.id), language]));
  const progressById = new Map(
    progress.map((item) => [String(item.languageId ?? item.language?.id ?? ''), item])
  );

  const result = {
    operation: 'read',
    project: projectView(project),
    targetLanguageCount: targets.length,
    targetLanguages: targets.map((id) =>
      languageView(id, languageById.get(id), progressById.get(id))
    )
  };

  if (STRING_ID) {
    requireNumeric(STRING_ID, 'string id');
    const source = await getString(STRING_ID);
    result.string = sourceView(source);
    if (LANGUAGE_ID) {
      ensureTargetLanguage(project, LANGUAGE_ID);
      result.translationsByLanguage = {
        [LANGUAGE_ID]: (await listTranslations(LANGUAGE_ID, STRING_ID)).map(translationView)
      };
    } else {
      result.translationsByLanguage = {};
      for (const languageId of targets) {
        result.translationsByLanguage[languageId] = (
          await listTranslations(languageId, STRING_ID)
        ).map(translationView);
      }
    }
  }

  return result;
}

async function verifyOperation() {
  if (TRANSLATION_ID) {
    requireNumeric(TRANSLATION_ID, 'translation id');
    const translation = await getTranslation(TRANSLATION_ID);
    if (LANGUAGE_ID && translation.languageId !== LANGUAGE_ID) {
      fail(`translation ${TRANSLATION_ID} belongs to ${translation.languageId}, not ${LANGUAGE_ID}`);
    }
    if (STRING_ID && String(translation.stringId) !== STRING_ID) {
      fail(`translation ${TRANSLATION_ID} belongs to string ${translation.stringId}, not ${STRING_ID}`);
    }
    const source = await getString(translation.stringId);
    const issues = validationIssues(
      sourceTextFor(source, translation.pluralCategoryName),
      translation.text
    );
    return {
      operation: 'verify',
      projectId: Number(PROJECT_ID),
      source: sourceView(source),
      translation: translationView(translation),
      validation: {
        valid: blockingIssues(issues).length === 0,
        issues
      }
    };
  }

  if (!STRING_ID || !LANGUAGE_ID) {
    fail('verify requires translation_id or both string_id and language_id');
  }
  requireNumeric(STRING_ID, 'string id');
  const project = await getProject();
  ensureTargetLanguage(project, LANGUAGE_ID);
  const source = await getString(STRING_ID);
  const translations = await listTranslations(LANGUAGE_ID, STRING_ID);
  return {
    operation: 'verify',
    projectId: Number(PROJECT_ID),
    source: sourceView(source),
    translations: translations.map(translationView)
  };
}

async function uploadOperation() {
  assertWriteAuthorized();
  requireNumeric(STRING_ID, 'string id');
  if (!LANGUAGE_ID) fail('upload requires language_id');
  if (!PLURAL_CATEGORIES.has(PLURAL_CATEGORY)) {
    fail('plural_category must be zero, one, two, few, many, other, or none');
  }

  const project = await getProject();
  ensureTargetLanguage(project, LANGUAGE_ID);
  const source = await getString(STRING_ID);
  const sourceText = sourceTextFor(source, PLURAL_CATEGORY);
  const validation = validateTranslation(sourceText, TEXT);

  const body = {
    stringId: Number(STRING_ID),
    languageId: LANGUAGE_ID,
    text: TEXT,
    addToTm: false
  };
  if (PLURAL_CATEGORY) body.pluralCategoryName = PLURAL_CATEGORY;

  const created = unwrap(
    await api(`/projects/${PROJECT_ID}/translations`, {
      method: 'POST',
      body
    })
  );

  let translationId = created?.id;
  if (!translationId) {
    const matches = await listTranslations(LANGUAGE_ID, STRING_ID);
    const found =
      matches.find(
        (item) =>
          item.text === TEXT &&
          (item.pluralCategoryName ?? null) === (PLURAL_CATEGORY || null)
      ) ?? matches.find((item) => item.text === TEXT);
    translationId = found?.id;
  }
  if (!translationId) {
    fail('upload succeeded but the new translation could not be read back');
  }

  const readBack = await getTranslation(translationId);
  if (readBack.text !== TEXT) {
    fail('upload verification failed: read-back text does not match the uploaded text');
  }
  if (readBack.languageId !== LANGUAGE_ID) {
    fail('upload verification failed: read-back language does not match');
  }
  if (String(readBack.stringId) !== STRING_ID) {
    fail('upload verification failed: read-back string does not match');
  }

  return {
    operation: 'upload',
    projectId: Number(PROJECT_ID),
    stringId: Number(STRING_ID),
    languageId: LANGUAGE_ID,
    pluralCategoryName: PLURAL_CATEGORY || null,
    source: sourceView(source),
    translation: translationView(readBack),
    validation,
    verified: true
  };
}

async function editOperation() {
  assertWriteAuthorized();
  requireNumeric(TRANSLATION_ID, 'translation id');

  const current = await getTranslation(TRANSLATION_ID);
  const project = await getProject();
  ensureTargetLanguage(project, current.languageId);
  const source = await getString(current.stringId);
  const sourceText = sourceTextFor(source, current.pluralCategoryName);
  const validation = validateTranslation(sourceText, TEXT);

  await api(`/projects/${PROJECT_ID}/translations`, {
    method: 'PATCH',
    body: [
      {
        op: 'replace',
        path: `/${TRANSLATION_ID}`,
        value: { text: TEXT }
      }
    ]
  });

  const readBack = await getTranslation(TRANSLATION_ID);
  if (readBack.text !== TEXT) {
    fail('edit verification failed: read-back text does not match the edited text');
  }

  return {
    operation: 'edit',
    projectId: Number(PROJECT_ID),
    translationId: Number(TRANSLATION_ID),
    stringId: Number(current.stringId),
    languageId: current.languageId,
    pluralCategoryName: current.pluralCategoryName ?? null,
    source: sourceView(source),
    translation: translationView(readBack),
    validation,
    verified: true
  };
}

async function main() {
  if (!TOKEN) fail('CROWDIN_PERSONAL_TOKEN is not available');
  if (!OPERATIONS.has(OPERATION)) {
    fail('operation must be read, upload, edit, or verify');
  }
  requireNumeric(PROJECT_ID, 'project id');

  let result;
  if (OPERATION === 'read') result = await readOperation();
  if (OPERATION === 'upload') result = await uploadOperation();
  if (OPERATION === 'edit') result = await editOperation();
  if (OPERATION === 'verify') result = await verifyOperation();

  console.log(`CROWDIN_AGENT_RESULT=${JSON.stringify(result)}`);
}

main().catch((error) => {
  console.error(`crowdin agent: ${error.message}`);
  process.exitCode = 1;
});
