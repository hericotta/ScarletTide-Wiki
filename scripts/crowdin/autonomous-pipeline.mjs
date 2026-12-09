#!/usr/bin/env node
/**
 * Autonomous Crowdin Translation Pipeline Orchestrator
 *
 * Executes the complete translation workflow either step-by-step or in a single
 * process:
 *   1. READ           Discover project, target languages, source string,
 *                     existing translations and approvals.
 *   2. UPLOAD         Create a draft only when no approved translation exists.
 *   3. VERIFY         Read the translation back and verify the exact text.
 *   4. EDIT           Revise the draft while preserving the translation id.
 *   5. VERIFY         Read back again; prove id/text/associations unchanged.
 *   6. LQA            Run the shared blocking validation checks.
 *   7. APPROVE        Approve through POST /projects/{id}/approvals.
 *   8. FINAL READ     Read the translation and approval resource one last time.
 *
 * Safety policies enforced by this script:
 * - An already-approved translation is never edited, replaced or deleted.
 * - Approval is refused when any blocking LQA check fails.
 * - Approval never overwrites an existing approval for another translation.
 * - Production project 950551 requires CROWDIN_PRODUCTION_WRITES_ENABLED=true.
 * - Every write/approval requires CROWDIN_AGENT_CONFIRM=I_UNDERSTAND.
 * - Non-production writes require the project in CROWDIN_WRITE_TEST_PROJECT_IDS.
 * - The Crowdin token is read from the environment and never printed.
 *
 * Operations are selected with CROWDIN_AGENT_OPERATION:
 *   read | upload | verify | edit | verify-after-edit | lqa | approve |
 *   final-read | full-pipeline
 *
 * The result is printed as a single machine-readable line:
 *   CROWDIN_AGENT_RESULT={json}
 */

import {
  extractHtmlTags,
  extractPlaceholders,
  validateValue
} from './validate-translations.mjs';

const API_BASE = (process.env.CROWDIN_API_BASE_URL || 'https://api.crowdin.com/api/v2')
  .replace(/\/+$/, '');
const TOKEN = process.env.CROWDIN_PERSONAL_TOKEN || '';
const OPERATION = String(process.env.CROWDIN_AGENT_OPERATION || '').trim();
const PROJECT_ID = String(process.env.CROWDIN_AGENT_PROJECT_ID || '').trim();
const LANGUAGE_ID = String(process.env.CROWDIN_AGENT_LANGUAGE_ID || '').trim();
const STRING_ID = String(process.env.CROWDIN_AGENT_STRING_ID || '').trim();
const TRANSLATION_ID = String(process.env.CROWDIN_AGENT_TRANSLATION_ID || '').trim();
const RAW_PLURAL_CATEGORY = String(process.env.CROWDIN_AGENT_PLURAL_CATEGORY || 'none').trim();
const PLURAL_CATEGORY = RAW_PLURAL_CATEGORY === 'none' ? '' : RAW_PLURAL_CATEGORY;
const TEXT = process.env.CROWDIN_AGENT_TEXT ?? '';
const FINAL_TEXT = process.env.CROWDIN_AGENT_FINAL_TEXT ?? '';
const CONFIRM = String(process.env.CROWDIN_AGENT_CONFIRM || '').trim();
const PRODUCTION_WRITES_ENABLED = String(
  process.env.CROWDIN_PRODUCTION_WRITES_ENABLED || ''
).trim();
const TEST_PROJECT_IDS = String(process.env.CROWDIN_WRITE_TEST_PROJECT_IDS || '')
  .split(/[\s,]+/)
  .map((value) => value.trim())
  .filter(Boolean);

const PRODUCTION_PROJECT_ID = '950551';
const OPERATIONS = new Set([
  'read',
  'upload',
  'verify',
  'edit',
  'verify-after-edit',
  'lqa',
  'approve',
  'final-read',
  'full-pipeline'
]);
const WRITE_OPERATIONS = new Set(['upload', 'edit', 'approve', 'full-pipeline']);
const PLURAL_CATEGORIES = new Set(['', 'zero', 'one', 'two', 'few', 'many', 'other']);
const MAX_TEXT_LENGTH = 20000;

const state = {
  translationId: null,
  stringId: null,
  languageId: null,
  sourceText: null,
  draftText: null,
  expectedFinalText: null,
  approvalId: null,
  lqaResult: null,
  startedAt: new Date().toISOString()
};

function fail(message) {
  throw new Error(message);
}

function requireNumeric(value, name) {
  if (!/^\d+$/.test(String(value)) || Number(value) <= 0) {
    fail(`${name} must be a positive integer`);
  }
  return String(value);
}

function requireLanguage(value) {
  if (!/^[A-Za-z0-9-]+$/.test(String(value))) {
    fail('language id must be a Crowdin language id');
  }
  return String(value);
}

function assertWriteAuthorized(operation) {
  if (CONFIRM !== 'I_UNDERSTAND') {
    fail(
      `write blocked: ${operation} requires CROWDIN_AGENT_CONFIRM=I_UNDERSTAND`
    );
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

function unwrap(payload) {
  return payload?.data ?? payload;
}

function listItems(payload) {
  return (payload?.data ?? []).map((item) => item?.data ?? item).filter(Boolean);
}

async function api(pathname, { method = 'GET', body } = {}) {
  if (!TOKEN) fail('CROWDIN_PERSONAL_TOKEN is not available');

  const response = await fetch(`${API_BASE}${pathname}`, {
    method,
    headers: {
      authorization: `Bearer ${TOKEN}`,
      accept: 'application/json',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      'user-agent': 'ZeroERA-Crowdin-Autonomous-Agent'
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
    fail(
      `Crowdin API ${method} ${pathname.split('?')[0]} returned HTTP ${response.status}: ${message}`
    );
  }

  return payload;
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

function query(pathname, params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== '' && value !== null && value !== undefined) {
      search.set(key, String(value));
    }
  }
  const suffix = search.toString();
  return suffix ? `${pathname}?${suffix}` : pathname;
}

// ---------------------------------------------------------------------------
// API resource helpers
// ---------------------------------------------------------------------------

async function getProject() {
  return unwrap(await api(`/projects/${PROJECT_ID}`));
}

function targetLanguages(project) {
  const ids = Array.isArray(project?.targetLanguageIds)
    ? [
        ...new Set(
          project.targetLanguageIds.map((value) => String(value).trim()).filter(Boolean)
        )
      ]
    : [];
  if (ids.length === 0) fail('project has no enabled target languages');
  return ids;
}

function ensureTargetLanguage(project, languageId) {
  const id = requireLanguage(languageId);
  if (!targetLanguages(project).includes(id)) {
    fail(`language ${id} is not an enabled target language of project ${PROJECT_ID}`);
  }
  return id;
}

async function getString(stringId) {
  requireNumeric(stringId, 'string id');
  return unwrap(await api(`/projects/${PROJECT_ID}/strings/${stringId}`));
}

async function getTranslation(translationId) {
  requireNumeric(translationId, 'translation id');
  return unwrap(await api(`/projects/${PROJECT_ID}/translations/${translationId}`));
}

/**
 * List translations for a string/language pair. Crowdin's list payload has
 * been observed to omit stringId/languageId on some projects, so the query
 * parameters are used as a fallback for those fields.
 */
async function listTranslations(languageId, stringId) {
  const payload = await api(
    query(`/projects/${PROJECT_ID}/translations`, {
      languageId,
      stringId
    })
  );
  return listItems(payload).map((translation) => ({
    ...translation,
    stringId: translation?.stringId ?? Number(stringId),
    languageId: translation?.languageId ?? languageId
  }));
}

async function listApprovals(stringId, languageId) {
  const payload = await api(
    query(`/projects/${PROJECT_ID}/approvals`, { stringId, languageId })
  );
  return listItems(payload).map((approval) => ({
    ...approval,
    stringId: approval?.stringId ?? Number(stringId),
    languageId: approval?.languageId ?? languageId
  }));
}

/**
 * Crowdin's approval resource represents an active approval by its existence;
 * the list payload does not include an approvalStatus field. This lookup is
 * used only to detect approval without needing string/language context.
 */
async function listApprovalsByTranslation(translationId) {
  const payload = await api(
    query(`/projects/${PROJECT_ID}/approvals`, { translationId })
  );
  return listItems(payload);
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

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

function sourceView(source) {
  return {
    id: source?.id ?? null,
    identifier: source?.identifier ?? null,
    text: source?.text ?? null,
    context: source?.context ?? null,
    maxLength: source?.maxLength ?? null,
    type: source?.type ?? null,
    isHidden: source?.isHidden ?? null,
    fileId: source?.fileId ?? null
  };
}

function translationView(translation) {
  return {
    id: translation?.id ?? null,
    stringId: translation?.stringId ?? null,
    languageId: translation?.languageId ?? null,
    text: translation?.text ?? null,
    pluralCategoryName: translation?.pluralCategoryName ?? null,
    createdAt: translation?.createdAt ?? null,
    approvalStatus: translation?.approvalStatus ?? null
  };
}

function approvalView(approval) {
  return {
    id: approval?.id ?? null,
    translationId: approval?.translationId ?? null,
    stringId: approval?.stringId ?? null,
    languageId: approval?.languageId ?? null,
    approvalStatus: approval?.approvalStatus ?? null,
    approved: isActiveApproval(approval),
    createdAt: approval?.createdAt ?? null
  };
}

/**
 * An approval resource with no explicit status is an active approval; the
 * Crowdin list/get approval payloads omit approvalStatus. Only explicit
 * disapproval/rejection statuses are treated as inactive.
 */
function isActiveApproval(approval) {
  const status = String(approval?.approvalStatus ?? '').toLowerCase();
  return status !== 'disapproved' && status !== 'rejected';
}

function approvalForTranslation(approvals, translationId) {
  return (
    approvals.find(
      (approval) =>
        String(approval.translationId) === String(translationId) && isActiveApproval(approval)
    ) ?? null
  );
}

/**
 * Resolve the string/language of a translation. Crowdin's single-translation
 * payload omits both fields, so callers may supply string_id/language_id, or
 * the association may be present in the payload or its approval record.
 */
async function resolveTranslationContext(translation) {
  const translationId = String(translation?.id ?? '');
  let stringId = translation?.stringId
    ? String(translation.stringId)
    : STRING_ID || state.stringId || '';
  let languageId = translation?.languageId
    ? String(translation.languageId)
    : LANGUAGE_ID || state.languageId || '';

  if (!stringId || !languageId) {
    const approvals = await listApprovalsByTranslation(translationId);
    const approval = approvalForTranslation(approvals, translationId);
    if (!stringId && approval?.stringId) stringId = String(approval.stringId);
    if (!languageId && approval?.languageId) languageId = String(approval.languageId);
  }

  if (!stringId) {
    fail(`translation ${translationId} does not expose its source string; supply string_id`);
  }
  if (!languageId) {
    fail(`translation ${translationId} does not expose its target language; supply language_id`);
  }
  return { stringId, languageId };
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function sourceTextFor(source, pluralCategory) {
  const value = source?.text;
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    if (!pluralCategory) {
      fail(`string ${source?.id ?? ''} has plural forms; plural_category is required`);
    }
    if (!Object.prototype.hasOwnProperty.call(value, pluralCategory)) {
      fail(`string ${source?.id ?? ''} has no plural category ${pluralCategory}`);
    }
    return String(value[pluralCategory]);
  }
  fail(`string ${source?.id ?? ''} has no source text`);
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

  const sourcePlaceholders = extractPlaceholders(sourceText);
  const targetPlaceholders = extractPlaceholders(translatedText);
  if (sourcePlaceholders.join('\u0000') !== targetPlaceholders.join('\u0000')) {
    issues.push({
      severity: 'error',
      code: 'PLACEHOLDER_MISMATCH',
      message: `source [${sourcePlaceholders.join(', ')}], translation [${targetPlaceholders.join(', ')}]`
    });
  }

  return issues;
}

function blockingIssues(issues) {
  return issues.filter(
    (item) => item.severity === 'error' || item.code === 'PLACEHOLDER_MISMATCH'
  );
}

function validateTranslationText(sourceText, translatedText) {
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
  return { valid: true, issues };
}

// ---------------------------------------------------------------------------
// State seeding for individual operations
// ---------------------------------------------------------------------------

async function seedStateFromEnvironment() {
  if (TRANSLATION_ID) {
    requireNumeric(TRANSLATION_ID, 'translation id');
    const translation = await getTranslation(TRANSLATION_ID);
    const context = await resolveTranslationContext(translation);
    const source = await getString(context.stringId);
    const approvals = await listApprovalsByTranslation(TRANSLATION_ID);
    state.translationId = String(translation.id ?? TRANSLATION_ID);
    state.stringId = context.stringId;
    state.languageId = context.languageId;
    state.sourceText = sourceTextFor(
      source,
      translation?.pluralCategoryName ?? PLURAL_CATEGORY
    );
    return { translation, source, approvals };
  }

  if (STRING_ID) {
    requireNumeric(STRING_ID, 'string id');
    state.stringId = STRING_ID;
    if (LANGUAGE_ID) state.languageId = requireLanguage(LANGUAGE_ID);
    const source = await getString(STRING_ID);
    state.sourceText = sourceTextFor(
      source,
      PLURAL_CATEGORY
    );
    return { translation: null, source };
  }

  if (LANGUAGE_ID) state.languageId = requireLanguage(LANGUAGE_ID);
  return { translation: null, source: null };
}

// ---------------------------------------------------------------------------
// Step 1: READ
// ---------------------------------------------------------------------------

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
    project: {
      id: project?.id ?? Number(PROJECT_ID),
      identifier: project?.identifier ?? null,
      name: project?.name ?? null,
      sourceLanguageId: project?.sourceLanguageId ?? null,
      targetLanguageIds: targets
    },
    targetLanguageCount: targets.length,
    targetLanguages: targets.map((id) =>
      languageView(id, languageById.get(id), progressById.get(id))
    ),
    string: null,
    translations: [],
    approvals: []
  };

  if (STRING_ID) {
    requireNumeric(STRING_ID, 'string id');
    const source = await getString(STRING_ID);
    result.string = sourceView(source);

    if (LANGUAGE_ID) {
      ensureTargetLanguage(project, LANGUAGE_ID);
      result.translations = (await listTranslations(LANGUAGE_ID, STRING_ID)).map(translationView);
      result.approvals = (await listApprovals(STRING_ID, LANGUAGE_ID)).map(approvalView);
    } else {
      result.translationsByLanguage = {};
      result.approvalsByLanguage = {};
      for (const languageId of targets) {
        const languageTranslations = await listTranslations(languageId, STRING_ID);
        const languageApprovals = await listApprovals(STRING_ID, languageId);
        result.translationsByLanguage[languageId] = languageTranslations.map(translationView);
        result.approvalsByLanguage[languageId] = languageApprovals.map(approvalView);
      }
    }
  }

  state.stringId = STRING_ID || state.stringId;
  state.languageId = LANGUAGE_ID || state.languageId;
  if (result.string) {
    try {
      state.sourceText = sourceTextFor(
        { id: result.string.id, text: result.string.text },
        PLURAL_CATEGORY
      );
    } catch {
      // Reading a plural string without selecting a category is not an error
      // for a read-only discovery operation; the raw text stays in the result.
      state.sourceText = null;
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Step 2: UPLOAD
// ---------------------------------------------------------------------------

async function uploadOperation() {
  assertWriteAuthorized('upload');
  if (!STRING_ID) fail('upload requires string_id');
  if (!LANGUAGE_ID) fail('upload requires language_id');
  if (!TEXT.trim()) fail('upload requires non-empty text');
  if (!PLURAL_CATEGORIES.has(PLURAL_CATEGORY)) {
    fail('plural_category must be zero, one, two, few, many, other, or none');
  }

  const project = await getProject();
  ensureTargetLanguage(project, LANGUAGE_ID);
  const source = await getString(STRING_ID);
  const sourceText = sourceTextFor(source, PLURAL_CATEGORY);
  const validation = validateTranslationText(sourceText, TEXT);

  const existingTranslations = await listTranslations(LANGUAGE_ID, STRING_ID);
  const existingApprovals = await listApprovals(STRING_ID, LANGUAGE_ID);
  const activeApprovals = existingApprovals.filter(isActiveApproval);

  const approvedTranslation =
    existingTranslations.find((item) => item.approvalStatus === 'approved') ??
    existingTranslations.find((item) =>
      activeApprovals.some((approval) => String(approval.translationId) === String(item.id))
    );
  if (approvedTranslation) {
    fail(
      `upload blocked: translation ${approvedTranslation.id} for string ${STRING_ID} ` +
        `(${LANGUAGE_ID}) is already approved and must not be replaced`
    );
  }
  // The approval resource is the source of truth. Its existence means an
  // approved translation exists even when no approvalStatus field is returned
  // and even if the approved translation is absent from the translations list.
  if (activeApprovals.length > 0) {
    fail(
      `upload blocked: an approved translation already exists for string ${STRING_ID} (${LANGUAGE_ID})`
    );
  }

  const identical = existingTranslations.find(
    (item) =>
      item.text === TEXT &&
      (item.pluralCategoryName ?? null) === (PLURAL_CATEGORY || null)
  );

  let translation;
  let reused = false;
  if (identical) {
    translation = identical;
    reused = true;
  } else {
    const body = {
      stringId: Number(STRING_ID),
      languageId: LANGUAGE_ID,
      text: TEXT,
      addToTm: false
    };
    if (PLURAL_CATEGORY) body.pluralCategoryName = PLURAL_CATEGORY;

    const created = unwrap(
      await api(`/projects/${PROJECT_ID}/translations`, { method: 'POST', body })
    );

    let translationId = created?.id;
    if (!translationId) {
      const refreshed = await listTranslations(LANGUAGE_ID, STRING_ID);
      const match = refreshed.find(
        (item) =>
          item.text === TEXT &&
          (item.pluralCategoryName ?? null) === (PLURAL_CATEGORY || null)
      );
      translationId = match?.id;
    }
    if (!translationId) fail('upload succeeded but the new translation could not be read back');
    translation = await getTranslation(translationId);
  }

  const translationId = String(translation.id ?? '');
  const readBack = await getTranslation(translationId);
  if (readBack.text !== TEXT) {
    fail('upload verification failed: read-back text does not match the uploaded text');
  }
  if (readBack.languageId && readBack.languageId !== LANGUAGE_ID) {
    fail('upload verification failed: read-back language does not match');
  }
  if (readBack.stringId && String(readBack.stringId) !== STRING_ID) {
    fail('upload verification failed: read-back string does not match');
  }

  state.translationId = translationId;
  state.stringId = STRING_ID;
  state.languageId = LANGUAGE_ID;
  state.draftText = TEXT;
  state.sourceText = sourceText;

  return {
    operation: 'upload',
    projectId: Number(PROJECT_ID),
    stringId: Number(STRING_ID),
    languageId: LANGUAGE_ID,
    pluralCategoryName: PLURAL_CATEGORY || null,
    translationId: Number(translationId),
    reused,
    source: sourceView(source),
    translation: translationView(readBack),
    validation,
    verified: true
  };
}

// ---------------------------------------------------------------------------
// Step 3/5: VERIFY
// ---------------------------------------------------------------------------

async function verifyOperation() {
  const seeded = await seedStateFromEnvironment();
  if (!state.translationId) {
    fail('verify requires translation_id or a preceding upload in the same run');
  }

  const translation = seeded.translation ?? (await getTranslation(state.translationId));
  const context = await resolveTranslationContext(translation);
  const stringId = context.stringId;
  const languageId = context.languageId;

  if (LANGUAGE_ID && languageId !== LANGUAGE_ID) {
    fail(`verify failed: translation ${translation.id} belongs to ${languageId}, not ${LANGUAGE_ID}`);
  }
  if (STRING_ID && String(stringId) !== STRING_ID) {
    fail(`verify failed: translation ${translation.id} belongs to string ${stringId}, not ${STRING_ID}`);
  }
  if (TEXT.trim() && translation.text !== TEXT) {
    fail(
      `verify failed: translation text "${translation.text}" does not match expected "${TEXT}"`
    );
  }

  const source = await getString(stringId);
  const sourceText = sourceTextFor(source, translation.pluralCategoryName ?? PLURAL_CATEGORY);
  const issues = validationIssues(sourceText, translation.text);
  const blocking = blockingIssues(issues);

  state.stringId = String(stringId);
  state.languageId = String(languageId);
  state.sourceText = sourceText;

  return {
    operation: 'verify',
    projectId: Number(PROJECT_ID),
    source: sourceView(source),
    translation: translationView(translation),
    validation: { valid: blocking.length === 0, issues }
  };
}

// ---------------------------------------------------------------------------
// Step 4: EDIT
// ---------------------------------------------------------------------------

async function editOperation() {
  assertWriteAuthorized('edit');
  if (!state.translationId) {
    await seedStateFromEnvironment();
  }
  if (!state.translationId) fail('edit requires translation_id');

  const translation = await getTranslation(state.translationId);
  const context = await resolveTranslationContext(translation);
  const stringId = context.stringId;
  const languageId = context.languageId;
  const approvals = await listApprovalsByTranslation(state.translationId);
  if (
    translation.approvalStatus === 'approved' ||
    approvalForTranslation(approvals, state.translationId)
  ) {
    fail(
      `edit blocked: translation ${state.translationId} is already approved and must not be edited`
    );
  }

  const finalText = FINAL_TEXT || TEXT;
  if (!finalText.trim()) fail('edit requires non-empty text');

  const source = await getString(stringId);
  const sourceText = sourceTextFor(source, translation.pluralCategoryName ?? PLURAL_CATEGORY);
  const validation = validateTranslationText(sourceText, finalText);

  await api(`/projects/${PROJECT_ID}/translations`, {
    method: 'PATCH',
    body: [
      {
        op: 'replace',
        path: `/${state.translationId}`,
        value: { text: finalText }
      }
    ]
  });

  const readBack = await getTranslation(state.translationId);
  if (readBack.text !== finalText) {
    fail('edit verification failed: read-back text does not match the edited text');
  }
  if (String(readBack.id) !== String(state.translationId)) {
    fail('edit verification failed: translation id changed during edit');
  }
  if (readBack.stringId && String(readBack.stringId) !== String(stringId)) {
    fail('edit verification failed: string association changed during edit');
  }
  if (readBack.languageId && readBack.languageId !== languageId) {
    fail('edit verification failed: language association changed during edit');
  }

  state.expectedFinalText = finalText;
  state.stringId = String(stringId);
  state.languageId = String(languageId);
  state.sourceText = sourceText;

  return {
    operation: 'edit',
    projectId: Number(PROJECT_ID),
    translationId: Number(state.translationId),
    stringId: Number(stringId),
    languageId,
    pluralCategoryName: translation.pluralCategoryName ?? null,
    source: sourceView(source),
    translation: translationView(readBack),
    previousText: translation.text,
    finalText,
    validation,
    idPreserved: true,
    verified: true
  };
}

async function verifyAfterEditOperation() {
  if (!state.translationId) await seedStateFromEnvironment();
  if (!state.translationId) fail('verify-after-edit requires translation_id');

  const expected = FINAL_TEXT || state.expectedFinalText || TEXT;
  if (!expected) fail('verify-after-edit requires final text');

  const translation = await getTranslation(state.translationId);
  if (translation.text !== expected) {
    fail(
      `verify-after-edit failed: translation text "${translation.text}" does not match "${expected}"`
    );
  }
  if (String(translation.id) !== String(state.translationId)) {
    fail('verify-after-edit failed: translation id changed');
  }

  const context = await resolveTranslationContext(translation);
  const stringId = context.stringId;
  const languageId = context.languageId;
  if (STRING_ID && String(stringId) !== STRING_ID) {
    fail(`verify-after-edit failed: string id ${stringId} does not match ${STRING_ID}`);
  }
  if (LANGUAGE_ID && languageId !== LANGUAGE_ID) {
    fail(`verify-after-edit failed: language id ${languageId} does not match ${LANGUAGE_ID}`);
  }

  const source = await getString(stringId);
  const sourceText = sourceTextFor(source, translation.pluralCategoryName ?? PLURAL_CATEGORY);
  const issues = validationIssues(sourceText, translation.text);
  const blocking = blockingIssues(issues);

  state.stringId = String(stringId);
  state.languageId = String(languageId);
  state.sourceText = sourceText;
  state.expectedFinalText = expected;

  return {
    operation: 'verify-after-edit',
    projectId: Number(PROJECT_ID),
    source: sourceView(source),
    translation: translationView(translation),
    validation: { valid: blocking.length === 0, issues },
    idPreserved: true
  };
}

// ---------------------------------------------------------------------------
// Step 6: LQA
// ---------------------------------------------------------------------------

async function lqaOperation() {
  if (!state.translationId) await seedStateFromEnvironment();
  if (!state.translationId) fail('lqa requires translation_id');

  const translation = await getTranslation(state.translationId);
  const context = await resolveTranslationContext(translation);
  const stringId = context.stringId;
  const languageId = context.languageId;

  const source = await getString(stringId);
  const sourceText = sourceTextFor(source, translation.pluralCategoryName ?? PLURAL_CATEGORY);
  const issues = validationIssues(sourceText, translation.text);
  const blocking = blockingIssues(issues);

  state.stringId = String(stringId);
  state.languageId = String(languageId);
  state.sourceText = sourceText;
  state.lqaResult = {
    valid: blocking.length === 0,
    issues,
    blocking
  };

  if (blocking.length > 0) {
    fail(
      `LQA failed: ${blocking
        .map((item) => `${item.code}: ${item.message}`)
        .join('; ')}`
    );
  }

  return {
    operation: 'lqa',
    projectId: Number(PROJECT_ID),
    translationId: Number(state.translationId),
    stringId: Number(stringId),
    languageId,
    sourceText,
    translationText: translation.text,
    valid: true,
    issues,
    blocking: []
  };
}

// ---------------------------------------------------------------------------
// Step 7: APPROVE
// ---------------------------------------------------------------------------

async function approveOperation() {
  assertWriteAuthorized('approve');
  if (!state.translationId) await seedStateFromEnvironment();
  if (!state.translationId) fail('approve requires translation_id');

  const translation = await getTranslation(state.translationId);
  const context = await resolveTranslationContext(translation);
  const stringId = context.stringId;
  const languageId = context.languageId;

  const project = await getProject();
  ensureTargetLanguage(project, languageId);
  const source = await getString(stringId);
  const sourceText = sourceTextFor(source, translation.pluralCategoryName ?? PLURAL_CATEGORY);

  const issues = validationIssues(sourceText, translation.text);
  const blocking = blockingIssues(issues);
  if (blocking.length > 0) {
    fail(
      `approval blocked by LQA failures: ${blocking
        .map((item) => `${item.code}: ${item.message}`)
        .join('; ')}`
    );
  }

  const existingApprovals = await listApprovals(stringId, languageId);
  const ownApproval = approvalForTranslation(existingApprovals, state.translationId);
  const otherApproval = existingApprovals.find(
    (approval) =>
      isActiveApproval(approval) &&
      String(approval.translationId) !== String(state.translationId)
  );
  if (otherApproval) {
    fail(
      `approval blocked: translation ${otherApproval.translationId} is already approved for ` +
        `string ${stringId} (${languageId}); refusing to overwrite it`
    );
  }

  let approvalId = ownApproval?.id ?? null;
  if (!ownApproval) {
    const created = unwrap(
      await api(`/projects/${PROJECT_ID}/approvals`, {
        method: 'POST',
        body: { translationId: Number(state.translationId) }
      })
    );
    approvalId = created?.id ?? null;
  }

  const readBackTranslation = await getTranslation(state.translationId);
  if (readBackTranslation.text !== translation.text) {
    fail('approval verification failed: translation text changed during approval');
  }
  if (
    readBackTranslation.approvalStatus != null &&
    readBackTranslation.approvalStatus !== 'approved'
  ) {
    fail(
      `approval verification failed: translation ${state.translationId} approval status is ` +
        `${readBackTranslation.approvalStatus}, expected approved`
    );
  }

  const approvals = await listApprovals(stringId, languageId);
  const approvalRecord = approvalForTranslation(approvals, state.translationId);
  if (!approvalRecord) {
    fail(`approval verification failed: no approval record for translation ${state.translationId}`);
  }
  if (approvalRecord.stringId && String(approvalRecord.stringId) !== String(stringId)) {
    fail('approval verification failed: approval string id mismatch');
  }
  if (approvalRecord.languageId && approvalRecord.languageId !== languageId) {
    fail('approval verification failed: approval language id mismatch');
  }

  state.approvalId = approvalId;
  state.stringId = String(stringId);
  state.languageId = String(languageId);
  state.expectedFinalText = translation.text;

  return {
    operation: 'approve',
    projectId: Number(PROJECT_ID),
    translationId: Number(state.translationId),
    stringId: Number(stringId),
    languageId,
    source: sourceView(source),
    translation: translationView(readBackTranslation),
    approval: approvalView(approvalRecord),
    approvalStatus: 'approved',
    approvalStatusSource: 'approval-resource',
    alreadyApproved: Boolean(ownApproval),
    verified: true
  };
}

// ---------------------------------------------------------------------------
// Step 8: FINAL READ
// ---------------------------------------------------------------------------

async function finalReadOperation() {
  if (!state.translationId) await seedStateFromEnvironment();
  if (!state.translationId) fail('final-read requires translation_id');

  const translation = await getTranslation(state.translationId);
  const context = await resolveTranslationContext(translation);
  const stringId = context.stringId;
  const languageId = context.languageId;

  if (STRING_ID && String(stringId) !== STRING_ID) {
    fail(`final-read failed: string id ${stringId} does not match ${STRING_ID}`);
  }
  if (LANGUAGE_ID && languageId !== LANGUAGE_ID) {
    fail(`final-read failed: language id ${languageId} does not match ${LANGUAGE_ID}`);
  }

  const expected = FINAL_TEXT || state.expectedFinalText;
  if (expected && translation.text !== expected) {
    fail(
      `final-read failed: translation text "${translation.text}" does not match "${expected}"`
    );
  }

  const approvals = await listApprovals(stringId, languageId);
  const approvalRecord = approvalForTranslation(approvals, state.translationId);
  if (!approvalRecord) {
    fail(`final-read failed: no approval record found for translation ${state.translationId}`);
  }
  if (approvalRecord.stringId && String(approvalRecord.stringId) !== String(stringId)) {
    fail('final-read failed: approval string id mismatch');
  }
  if (approvalRecord.languageId && approvalRecord.languageId !== languageId) {
    fail('final-read failed: approval language id mismatch');
  }

  state.approvalId = approvalRecord.id ?? state.approvalId;

  return {
    operation: 'final-read',
    projectId: Number(PROJECT_ID),
    translationId: Number(state.translationId),
    stringId: Number(stringId),
    languageId,
    finalText: translation.text,
    translation: translationView(translation),
    approval: approvalView(approvalRecord),
    approvalStatus: 'approved',
    approvalStatusSource: 'approval-resource',
    approvalId: state.approvalId,
    startedAt: state.startedAt,
    finishedAt: new Date().toISOString(),
    success: true
  };
}

// ---------------------------------------------------------------------------
// Full pipeline
// ---------------------------------------------------------------------------

async function fullPipelineOperation() {
  assertWriteAuthorized('full-pipeline');
  if (!STRING_ID) fail('full-pipeline requires string_id');
  if (!LANGUAGE_ID) fail('full-pipeline requires language_id');
  if (!TEXT.trim()) fail('full-pipeline requires non-empty text');

  const steps = [];
  steps.push(await readOperation());
  steps.push(await uploadOperation());
  steps.push(await verifyOperation());
  steps.push(await editOperation());
  steps.push(await verifyAfterEditOperation());
  steps.push(await lqaOperation());
  steps.push(await approveOperation());
  const final = await finalReadOperation();

  const allSteps = [
    ...steps,
    {
      operation: final.operation,
      translationId: final.translationId,
      valid: true,
      verified: true
    }
  ];

  return {
    ...final,
    operation: 'full-pipeline',
    stepCount: allSteps.length,
    steps: allSteps.map((step) => ({
      operation: step.operation,
      translationId: step.translationId ?? state.translationId,
      valid: step.validation?.valid ?? step.valid ?? true,
      verified: step.verified ?? true
    }))
  };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

const DISPATCH = {
  read: readOperation,
  upload: uploadOperation,
  verify: verifyOperation,
  edit: editOperation,
  'verify-after-edit': verifyAfterEditOperation,
  lqa: lqaOperation,
  approve: approveOperation,
  'final-read': finalReadOperation,
  'full-pipeline': fullPipelineOperation
};

async function main() {
  if (!TOKEN) fail('CROWDIN_PERSONAL_TOKEN is not available');
  if (!OPERATIONS.has(OPERATION)) {
    fail(
      `operation must be one of: ${[...OPERATIONS].join(', ')}`
    );
  }
  requireNumeric(PROJECT_ID, 'project id');

  if (WRITE_OPERATIONS.has(OPERATION)) {
    assertWriteAuthorized(OPERATION);
  }

  const result = await DISPATCH[OPERATION]();
  console.log(`CROWDIN_AGENT_RESULT=${JSON.stringify(result)}`);
}

main().catch((error) => {
  console.error(`crowdin agent: ${error.message}`);
  process.exitCode = 1;
});
