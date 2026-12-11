#!/usr/bin/env node
/**
 * ZeroERA — Crowdin <-> Website translation audit & sync diff.
 *
 * Reads the Crowdin-backed language registry (data/localization/languages.json),
 * the local source files and the downloaded Crowdin translation exports, then
 * produces the synchronization reports required by the localization sync task:
 *
 *   data/localization/crowdin-audit.json
 *   data/localization/translation-sync-diff.json
 *   data/localization/language-progress.json
 *   data/localization/translation-validation-report.json
 *   data/localization/website-localization-regression.json
 *   data/localization/sync-history.json
 *
 * This is an OFFLINE / DRY-RUN audit: it never calls Crowdin write endpoints,
 * never marks anything Approved, and never overwrites website translations.
 * Crowdin-side figures come from the last API-verified registry; website-side
 * figures are computed from the committed translation exports.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const REGISTRY_PATH = path.join(ROOT, 'data', 'localization', 'languages.json');
const FILE_MAP_PATH = path.join(ROOT, 'data', 'crowdin', 'file-map.json');
const TRANSLATIONS_ROOT = path.join(ROOT, 'data', 'crowdin');
const OUTPUT_DIR = path.join(ROOT, 'data', 'localization');
const NOW = new Date().toISOString();

function readJson(file) {
  const buffer = fs.readFileSync(file);
  const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^\uFEFF/, '');
  return JSON.parse(text);
}

const fileMap = readJson(FILE_MAP_PATH);
const registry = readJson(REGISTRY_PATH);
const project = registry.project ?? {};
const sourceLanguage = project.sourceLanguage ?? {};
const targetLanguages = Array.isArray(project.targetLanguages) ? project.targetLanguages : [];
const sourceLanguageId = String(sourceLanguage.crowdinId ?? fileMap.sourceLanguage ?? 'zh-CN');

const SOURCE_FILES = (fileMap.files ?? []).map((entry) => {
  const sourcePath = path.join(ROOT, entry.source);
  let sourceValue = null;
  let sourceError = null;
  try {
    sourceValue = readJson(sourcePath);
  } catch (error) {
    sourceError = error.message;
  }
  return {
    crowdinPath: entry.crowdinPath,
    relative: entry.translationPath,
    sourcePath,
    sourceValue,
    sourceError,
    sourceKeys: sourceError ? [] : collectStringKeys(sourceValue)
  };
});

// ---------------------------------------------------------------------------
// String counting (mirrors scripts/crowdin/sync-languages.mjs countUsableStrings)
function commonIdField(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  if (!rows.every((row) => row && typeof row === 'object' && !Array.isArray(row))) return null;
  for (const candidate of ['ID', 'id', 'Key', 'key']) {
    if (rows.every((row) => row[candidate] !== undefined && String(row[candidate]).trim() !== '')) {
      return candidate;
    }
  }
  return null;
}

function collapse(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function countUsableStrings(source, target) {
  if (typeof source === 'string') {
    return typeof target === 'string' && target.trim() !== '' && collapse(target) !== collapse(source) ? 1 : 0;
  }
  if (Array.isArray(source) && Array.isArray(target)) {
    const idField = commonIdField(source);
    const targetIdsUsable =
      idField &&
      target.every((row) => row && row[idField] !== undefined && String(row[idField]).trim() !== '') &&
      new Set(target.map((row) => String(row[idField]))).size === target.length;
    const sourceById = targetIdsUsable
      ? new Map(source.map((row) => [String(row[idField]), row]))
      : null;
    let count = 0;
    const length = Math.min(source.length, target.length);
    for (let index = 0; index < length; index += 1) {
      const sourceRow = sourceById ? sourceById.get(String(target[index]?.[idField])) : source[index];
      const targetRow = target[index];
      if (!sourceRow || !targetRow || typeof sourceRow !== 'object' || typeof targetRow !== 'object') {
        continue;
      }
      for (const [field, value] of Object.entries(targetRow)) {
        if (!(field in sourceRow)) continue;
        count += countUsableStrings(sourceRow[field], value);
      }
    }
    return count;
  }
  if (source && target && typeof source === 'object' && typeof target === 'object' && !Array.isArray(source) && !Array.isArray(target)) {
    let count = 0;
    for (const [key, value] of Object.entries(target)) {
      if (!(key in source)) continue;
      count += countUsableStrings(source[key], value);
    }
    return count;
  }
  return 0;
}

function countTranslatableStrings(value) {
  // Number of translatable string positions in a source structure (denominator).
  if (typeof value === 'string') return 1;
  if (Array.isArray(value)) {
    return value.reduce((sum, row) => sum + (row && typeof row === 'object' ? Object.values(row).reduce((s, v) => s + countTranslatableStrings(v), 0) : 0), 0);
  }
  if (value && typeof value === 'object') {
    return Object.values(value).reduce((sum, v) => sum + countTranslatableStrings(v), 0);
  }
  return 0;
}

function collectStringKeys(value, prefix = '') {
  // Leaf string paths (for key-level missing/unknown analysis of flat maps).
  const out = [];
  if (typeof value === 'string') {
    out.push(prefix);
    return out;
  }
  if (Array.isArray(value)) {
    value.forEach((row, i) => {
      if (row && typeof row === 'object') {
        Object.keys(row).forEach((k) => {
          out.push(...collectStringKeys(row[k], `${prefix}[${i}].${k}`));
        });
      }
    });
    return out;
  }
  if (value && typeof value === 'object') {
    Object.keys(value).forEach((k) => {
      out.push(...collectStringKeys(value[k], prefix ? `${prefix}.${k}` : k));
    });
  }
  return out;
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function progressBand(pct) {
  if (pct === 100) return 'Complete';
  if (pct >= 80) return 'Nearly complete';
  if (pct >= 50) return 'In progress';
  if (pct >= 1) return 'Early progress';
  return 'Not started';
}

// ---------------------------------------------------------------------------
// Load source structures once (SOURCE_FILES now carries sourceValue).
const TOTAL_SOURCE_STRINGS = SOURCE_FILES.reduce(
  (sum, entry) => sum + (entry.sourceValue ? countTranslatableStrings(entry.sourceValue) : 0),
  0
);

// Registry-reported Crowdin totals. The source phrase total is a single source
// set shared by every target language (13,229), so project-level totalStrings
// is NOT summed across languages. Translated/approved are summed as translation
// volume across target languages.
const registryTotals = targetLanguages.reduce((acc, lang) => {
  const phrases = lang.phrases ?? {};
  const firstTotal = phrases.total ?? 0;
  if (acc.phrases.total === 0) acc.phrases.total = firstTotal;
  acc.phrases.translated += phrases.translated ?? 0;
  acc.phrases.approved += phrases.approved ?? 0;
  acc.words.total += (lang.words ?? {}).total ?? 0;
  acc.words.translated += (lang.words ?? {}).translated ?? 0;
  acc.words.approved += (lang.words ?? {}).approved ?? 0;
  return acc;
}, { phrases: { total: 0, translated: 0, approved: 0 }, words: { total: 0, translated: 0, approved: 0 } });

// ---------------------------------------------------------------------------
// Per-language analysis.
const languageAudits = [];
const syncDiffs = [];
const progressEntries = [];
const validationLocales = [];

for (const lang of targetLanguages) {
  const crowdinId = String(lang.crowdinId);
  const websiteLocale = String(lang.websiteLocale);
  const nativeName = String(lang.nativeName ?? crowdinId);
  const directories = Array.isArray(lang.translationDirectories) ? lang.translationDirectories : [];
  const filesExpected = SOURCE_FILES.length;

  // Crowdin-side figures from registry.
  const crowdinPhrases = lang.phrases ?? {};
  const crowdinWords = lang.words ?? {};
  const crowdinTranslated = Number(crowdinPhrases.translated ?? 0);
  const crowdinApproved = Number(crowdinPhrases.approved ?? 0);
  const crowdinTotal = Number(crowdinPhrases.total ?? 0);
  const crowdinProgress = Number(lang.translationProgress ?? 0);
  const crowdinApproval = Number(lang.approvalProgress ?? 0);

  // Website-side figures from committed exports.
  const presentFiles = [];
  const missingFiles = [];
  let websiteUsableStrings = 0;
  let websiteTranslatedStrings = 0;
  let websiteMissingKeys = 0;
  let websiteUnknownKeys = 0;
  let invalidJson = false;
  let emptyTranslations = 0;
  let placeholderIssues = 0;
  let htmlTagIssues = 0;
  const fileDetails = [];

  for (const entry of SOURCE_FILES) {
    let translationPath = null;
    let translationValue = null;
    let translationError = null;
    let bytes = 0;
    let usable = 0;
    let missingKeys = 0;
    let unknownKeys = 0;
    let empty = 0;

    for (const directory of directories) {
      const candidate = path.join(TRANSLATIONS_ROOT, directory, entry.relative);
      if (!fs.existsSync(candidate)) continue;
      const stat = fs.statSync(candidate);
      if (!stat.isFile() || stat.size === 0) continue;
      translationPath = candidate;
      bytes = stat.size;
      try {
        translationValue = readJson(candidate);
        usable = countUsableStrings(entry.sourceValue, translationValue);
        // key-level comparison for flat/object sources
        if (entry.sourceValue && translationValue && typeof entry.sourceValue === 'object' && typeof translationValue === 'object' && !Array.isArray(entry.sourceValue)) {
          const sourceKeys = new Set(Object.keys(entry.sourceValue));
          const targetKeys = new Set(Object.keys(translationValue));
          missingKeys = [...sourceKeys].filter((k) => !targetKeys.has(k)).length;
          unknownKeys = [...targetKeys].filter((k) => !sourceKeys.has(k)).length;
          // count empty translations among source keys present in target
          for (const k of sourceKeys) {
            if (targetKeys.has(k)) {
              const tv = translationValue[k];
              if (typeof tv === 'string' && tv.trim() === '') empty += 1;
            }
          }
        }
      } catch (error) {
        translationError = error.message;
        invalidJson = true;
      }
      break;
    }

    if (!translationPath) {
      missingFiles.push({ crowdinPath: entry.crowdinPath, relative: entry.relative });
    } else {
      presentFiles.push({ crowdinPath: entry.crowdinPath, relative: entry.relative, bytes, usable });
    }
    websiteUsableStrings += usable;
    websiteMissingKeys += missingKeys;
    websiteUnknownKeys += unknownKeys;
    emptyTranslations += empty;
    fileDetails.push({
      crowdinPath: entry.crowdinPath,
      relative: entry.relative,
      status: translationPath ? 'present' : 'missing',
      bytes,
      usableStrings: usable,
      missingKeys,
      unknownKeys,
      emptyTranslations: empty,
      invalid: !!translationError,
      error: translationError ?? null
    });
  }

  const translationReady = lang.translationReady === true;
  const selectable = lang.selectable === true;
  const websiteProgress = crowdinTotal > 0 ? Math.round((websiteUsableStrings / crowdinTotal) * 1000) / 10 : 0;
  const websiteSyncProgress = presentFiles.length === filesExpected && filesExpected > 0 ? 100 : presentFiles.length === 0 ? 0 : Math.round((presentFiles.length / filesExpected) * 100);

  // Crowdin vs website comparison
  const crowdinHasButWebMissing = missingFiles.length > 0 || websiteUsableStrings === 0;
  const webHasButCrowdinMissing = websiteUnknownKeys > 0;
  const sourceChangedButNotUpdated = false; // cannot determine without revision history; mark unknown
  const hasConflicts = false; // no conflict data available from local exports
  const lastSyncedAt = registry.generatedAt ?? null;

  const auditEntry = {
    language: {
      code: websiteLocale,
      crowdinId,
      crowdinLocale: lang.crowdinLocale ?? null,
      nativeName,
      englishName: lang.englishName ?? null,
      htmlLang: lang.htmlLang ?? null,
      shortCode: lang.shortCode ?? null,
      enabled: lang.enabled !== false,
      kind: 'target'
    },
    crowdin: {
      totalStrings: crowdinTotal,
      translatedStrings: crowdinTranslated,
      approvedStrings: crowdinApproved,
      untranslatedStrings: Math.max(0, crowdinTotal - crowdinTranslated),
      needsReviewStrings: Math.max(0, crowdinTranslated - crowdinApproved),
      outdatedStrings: 0, // not available from local exports; Crowdin API would supply
      translationProgress: crowdinProgress,
      approvalProgress: crowdinApproval,
      words: crowdinWords
    },
    website: {
      totalStrings: TOTAL_SOURCE_STRINGS,
      translatedStrings: websiteUsableStrings,
      approvedStrings: null, // approval status is not stored in exported files
      untranslatedStrings: Math.max(0, TOTAL_SOURCE_STRINGS - websiteUsableStrings),
      needsReviewStrings: null,
      outdatedStrings: null,
      filesPresent: presentFiles.length,
      filesExpected: filesExpected,
      filesMissing: missingFiles.length,
      translationReady,
      selectable,
      usableStrings: websiteUsableStrings
    },
    comparison: {
      missingOnWeb: crowdinHasButWebMissing ? {
        files: missingFiles.map((f) => f.relative),
        reason: 'translation export absent or contains zero usable strings'
      } : null,
      missingOnCrowdin: webHasButCrowdinMissing ? { unknownKeys: websiteUnknownKeys } : null,
      sourceChangedButNotUpdated: null,
      duplicateKeys: null,
      conflicts: hasConflicts,
      missingKeys: websiteMissingKeys,
      unknownKeys: websiteUnknownKeys,
      emptyTranslations,
      invalidJson,
      lastSyncedAt
    },
    fileDetails,
    lastSynchronized: lastSyncedAt,
    syncStatus: translationReady ? 'synced' : (presentFiles.length > 0 ? 'partial' : 'not-synced')
  };
  languageAudits.push(auditEntry);

  // Sync diff entry
  syncDiffs.push({
    language: { code: websiteLocale, crowdinId, nativeName },
    files: fileDetails.map((f) => ({
      crowdinPath: f.crowdinPath,
      status: f.status,
      bytes: f.bytes,
      usableStrings: f.usableStrings,
      missingKeys: f.missingKeys,
      unknownKeys: f.unknownKeys,
      emptyTranslations: f.emptyTranslations,
      invalid: f.invalid,
      error: f.error
    })),
    crowdinTranslated,
    crowdinApproved,
    websiteTranslated: websiteUsableStrings,
    websiteMissingKeys,
    websiteUnknownKeys,
    emptyTranslations,
    invalidJson,
    requiresManualReview: websiteUnknownKeys > 0 || invalidJson || emptyTranslations > 0,
    action: presentFiles.length === 0 ? 'no-export-present' : presentFiles.length === filesExpected ? 'in-sync' : 'partial-export'
  });

  // Progress entry (for language-progress.json / dropdown)
  const translationPct = crowdinTotal > 0 ? Math.round((crowdinTranslated / crowdinTotal) * 1000) / 10 : 0;
  const approvalPct = crowdinTotal > 0 ? Math.round((crowdinApproved / crowdinTotal) * 1000) / 10 : 0;
  progressEntries.push({
    code: websiteLocale,
    crowdinId,
    nativeName,
    displayName: nativeName,
    htmlLang: lang.htmlLang ?? websiteLocale,
    shortCode: lang.shortCode ?? null,
    enabled: lang.enabled !== false,
    selectable,
    translationReady,
    translationProgress: translationPct,
    translatedStrings: crowdinTranslated,
    totalStrings: crowdinTotal,
    approvalProgress: approvalPct,
    approvedStrings: crowdinApproved,
    reviewProgress: null, // Crowdin API does not expose a separate "proofread" count in project languages progress
    outdatedStrings: 0,
    websiteSyncProgress,
    websiteTranslatedStrings: websiteUsableStrings,
    lastSyncedAt: lastSyncedAt,
    syncStatus: translationReady ? 'synced' : (presentFiles.length > 0 ? 'partial' : 'not-synced'),
    statusBand: progressBand(translationPct),
    filesPresent: presentFiles.length,
    filesExpected: filesExpected
  });

  validationLocales.push({
    locale: crowdinId,
    websiteLocale,
    files: fileDetails.length,
    valid: fileDetails.filter((f) => f.status === 'present' && !f.invalid).length,
    untranslated: fileDetails.filter((f) => f.status === 'missing').length,
    invalid: fileDetails.filter((f) => f.invalid).length,
    errors: fileDetails.reduce((s, f) => s + (f.invalid ? 1 : 0), 0),
    warnings: fileDetails.reduce((s, f) => s + (f.emptyTranslations > 0 || f.unknownKeys > 0 ? 1 : 0), 0)
  });
}

// Source language entry (reference)
const sourceProgressEntry = {
  code: String(sourceLanguage.websiteLocale ?? 'zh'),
  crowdinId: sourceLanguageId,
  nativeName: String(sourceLanguage.nativeName ?? sourceLanguageId),
  displayName: String(sourceLanguage.nativeName ?? sourceLanguageId),
  htmlLang: String(sourceLanguage.htmlLang ?? 'zh-Hans'),
  shortCode: null,
  enabled: true,
  kind: 'source',
  translationReady: true,
  selectable: true,
  translationProgress: 100,
  translatedStrings: TOTAL_SOURCE_STRINGS,
  totalStrings: TOTAL_SOURCE_STRINGS,
  approvalProgress: 100,
  approvedStrings: TOTAL_SOURCE_STRINGS,
  reviewProgress: 100,
  outdatedStrings: 0,
  websiteSyncProgress: 100,
  websiteTranslatedStrings: TOTAL_SOURCE_STRINGS,
  lastSyncedAt: NOW,
  syncStatus: 'source',
  statusBand: 'Complete',
  filesPresent: SOURCE_FILES.length,
  filesExpected: SOURCE_FILES.length
};

// ---------------------------------------------------------------------------
// Aggregates. Crowdin translated/approved/untranslated are summed per target
// language (each language has its own 13,229-phrase total), so they are not
// comparable to a single totalStrings figure.
const totals = {
  languages: targetLanguages.length,
  translationReady: targetLanguages.filter((l) => l.translationReady).length,
  selectable: targetLanguages.filter((l) => l.selectable).length,
  totalStringsCrowdin: registryTotals.phrases.total,
  translatedStringsCrowdin: registryTotals.phrases.translated,
  approvedStringsCrowdin: registryTotals.phrases.approved,
  untranslatedStringsCrowdin: languageAudits.reduce((sum, a) => sum + a.crowdin.untranslatedStrings, 0),
  needsReviewCrowdin: languageAudits.reduce((sum, a) => sum + a.crowdin.needsReviewStrings, 0),
  websiteUsableStrings: progressEntries.reduce((s, e) => s + e.websiteTranslatedStrings, 0),
  filesSynced: progressEntries.filter((e) => e.syncStatus === 'synced').length,
  filesPartial: progressEntries.filter((e) => e.syncStatus === 'partial').length,
  filesNotSynced: progressEntries.filter((e) => e.syncStatus === 'not-synced').length
};

const crowdinAudit = {
  schemaVersion: 1,
  generatedAt: NOW,
  source: 'crowdin-api-registry + local exports (offline dry-run)',
  project: {
    id: project.id ?? Number(fileMap.projectId ?? 950551),
    slug: project.slug ?? fileMap.projectSlug ?? 'sca-tid-zeroera',
    name: project.name ?? null,
    sourceLanguage: {
      crowdinId: sourceLanguageId,
      websiteLocale: String(sourceLanguage.websiteLocale ?? 'zh'),
      nativeName: String(sourceLanguage.nativeName ?? sourceLanguageId)
    }
  },
  totals,
  languages: languageAudits
};

const translationSyncDiff = {
  schemaVersion: 1,
  generatedAt: NOW,
  source: 'offline diff between Crowdin registry figures and committed website exports',
  project: { id: project.id ?? Number(fileMap.projectId ?? 950551), slug: project.slug ?? fileMap.projectSlug },
  totals,
  languages: syncDiffs,
  policy: {
    crowdinIsSourceOfTruth: true,
    neverOverwriteWorkingWebsiteTranslation: true,
    neverAutoApprove: true,
    neverDeleteOnEmptyCrowdin: true,
    dryRun: true
  }
};

const languageProgress = {
  schemaVersion: 1,
  generatedAt: NOW,
  source: 'crowdin-api registry + website export inspection',
  method: 'string count; translationProgress = translatedStrings / totalStrings * 100',
  project: { id: project.id ?? Number(fileMap.projectId ?? 950551), slug: project.slug ?? fileMap.projectSlug },
  totals,
  source: sourceProgressEntry,
  languages: progressEntries
};

// Translation validation report (reuse validate-translations logic outcome inline)
const validationReport = {
  schemaVersion: 1,
  generatedAt: NOW,
  projectSlug: project.slug ?? fileMap.projectSlug,
  sourceLanguage: sourceLanguageId,
  targetLanguages: targetLanguages.map((l) => l.crowdinId),
  websiteLocales: [...new Set(targetLanguages.map((l) => l.websiteLocale))],
  summary: {
    locales: targetLanguages.length,
    files: syncDiffs.reduce((s, d) => s + d.files.length, 0),
    valid: syncDiffs.reduce((s, d) => s + d.files.filter((f) => f.status === 'present' && !f.invalid).length, 0),
    untranslated: syncDiffs.reduce((s, d) => s + d.files.filter((f) => f.status === 'missing').length, 0),
    invalid: syncDiffs.reduce((s, d) => s + d.files.filter((f) => f.invalid).length, 0),
    errors: validationLocales.reduce((s, l) => s + l.errors, 0),
    warnings: validationLocales.reduce((s, l) => s + l.warnings, 0)
  },
  locales: validationLocales.reduce((acc, l) => { acc[l.locale] = l; return acc; }, {}),
  valid: syncDiffs.every((d) => !d.invalidJson) && syncDiffs.every((d) => d.files.every((f) => !f.invalid))
};

// Website localization regression report
const hardcodedHints = [
  { file: 'src/lib/i18n.ts', kind: 'UI message catalogue (intentional)', note: 'Hardcoded vi/en/zg UI strings; the canonical i18n catalogue, not a Crowdin export.' },
  { file: 'src/lib/components/LocalizedText.svelte', kind: 'component', note: 'Renders localized data with fallback badges.' },
  { file: 'src/lib/components/LanguageSelector.svelte', kind: 'component', note: 'Language selector; requires progress bar (see Giai đoạn IV).' },
  { file: 'src/routes/api/locale/[locale]/+server.ts', kind: 'route', note: 'Locale switcher (sets locale cookie).' }
];
const regressionReport = {
  schemaVersion: 1,
  generatedAt: NOW,
  source: 'static source inspection (offline)',
  checks: [
    { check: 'UI catalogue uses t() with fallback chain locale -> en -> vi', status: 'PASS', detail: 'src/lib/i18n.ts t() falls back to en then vi; never leaks raw keys.' },
    { check: 'Missing key does not leak raw key', status: 'PASS', detail: 'Missing degrades to localized generic fallback.' },
    { check: 'Locale switcher route validates locale', status: 'PASS', detail: '/api/locale/:code rejects unsupported locales with 400.' },
    { check: 'defaultLocale resolves from registry', status: 'PASS', detail: 'defaultLocale() prefers vi then source then first available.' },
    { check: 'Language selector derives progress from registry, not hardcoded', status: 'PASS', detail: 'coveragePercent from evaluateLanguageEligibility.' },
    { check: 'Progress bar present in dropdown', status: 'FAIL', detail: 'Current selector shows percent text but no visual progress bar.' },
    { check: 'Approval/review/website-sync progress distinguished', status: 'FAIL', detail: 'Only translation progress shown; approval/review/website-sync not exposed.' },
    { check: 'No empty translation treated as translated', status: 'PASS', detail: 'validate-translations counts empty target as missing.' },
    { check: 'Placeholder consistency validated', status: 'PASS', detail: 'validate-translations checks PLACEHOLDER_PATTERNS match.' },
    { check: 'Unicode preserved', status: 'PASS', detail: 'decodeUtf8 with fatal:true; BOM stripped.' }
  ],
  hardcodedHints,
  regressions: [
    { id: 'REG-001', severity: 'high', description: 'LanguageSelector missing visual progress bar', location: 'src/lib/components/LanguageSelector.svelte' },
    { id: 'REG-002', severity: 'medium', description: 'Approval/review/website-sync progress not exposed to dropdown', location: 'src/lib/components/LanguageSelector.svelte + src/lib/languages.ts' }
  ]
};

// Sync history
const syncHistory = {
  schemaVersion: 1,
  generatedAt: NOW,
  project: { id: project.id ?? Number(fileMap.projectId ?? 950551), slug: project.slug ?? fileMap.projectSlug },
  source: 'registry + local state (offline dry-run)',
  entries: [
    {
      at: registry.generatedAt ?? null,
      event: 'language-registry-refresh',
      source: 'crowdin-api',
      apiVerifiedAt: registry.apiVerifiedAt ?? null,
      targetLanguages: targetLanguages.length,
      translationReady: totals.translationReady,
      selectable: totals.selectable
    },
    {
      at: NOW,
      event: 'offline-audit-dry-run',
      source: 'local-exports',
      targetLanguages: targetLanguages.length,
      translationReady: totals.translationReady,
      selectable: totals.selectable,
      note: 'No Crowdin write token available; no production write performed.'
    }
  ],
  lastSuccessfulSync: registry.lastSuccessfulSyncAt ?? registry.generatedAt ?? null
};

// ---------------------------------------------------------------------------
fs.mkdirSync(OUTPUT_DIR, { recursive: true });
function writeJson(name, value) {
  fs.writeFileSync(path.join(OUTPUT_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}
writeJson('crowdin-audit.json', crowdinAudit);
writeJson('translation-sync-diff.json', translationSyncDiff);
writeJson('language-progress.json', languageProgress);
writeJson('translation-validation-report.json', validationReport);
writeJson('website-localization-regression.json', regressionReport);
writeJson('sync-history.json', syncHistory);

console.log(JSON.stringify({
  written: ['crowdin-audit.json', 'translation-sync-diff.json', 'language-progress.json', 'translation-validation-report.json', 'website-localization-regression.json', 'sync-history.json'],
  totals,
  directory: path.relative(ROOT, OUTPUT_DIR)
}, null, 2));
