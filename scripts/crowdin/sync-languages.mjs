#!/usr/bin/env node
/**
 * Discover the languages enabled in the Crowdin project and write the public
 * language registry consumed by the website.
 *
 * The Crowdin API is the authority for:
 *   - the project source language;
 *   - the target languages actually enabled in the project;
 *   - each language's Crowdin code, locale, two/three-letter codes and name.
 *
 * Local translation files decide whether a language is ready to be offered by
 * the website. A language configured in Crowdin but without any downloaded
 * file is kept in the registry as "not ready" instead of being shown as
 * available.
 *
 * Usage:
 *   CROWDIN_PERSONAL_TOKEN=... node scripts/crowdin/sync-languages.mjs --write
 *   node scripts/crowdin/sync-languages.mjs --fixture tests/fixtures/crowdin-languages.json --write
 *
 * No token is ever written to the output.
 */
import fs from 'node:fs';
import path from 'node:path';

import {
  UI_MESSAGE_LOCALES,
  canonicalizeLocale,
  dedupeLanguageEntries,
  englishLanguageName,
  htmlLangFor,
  languageFamilyKey,
  localeBase,
  nativeLanguageName,
  shortCodeFor,
  translationDirectoriesFor,
  translationPathFor,
  websiteLocaleFor
} from '../localization/language-registry.mjs';

const ROOT = process.cwd();
const args = process.argv.slice(2);

function argValue(name, fallback = '') {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}
function hasArg(name) {
  return args.includes(name);
}

const METADATA_PATH = path.resolve(ROOT, argValue('--metadata', 'data/localization/languages.json'));
const FILE_MAP_PATH = path.resolve(ROOT, argValue('--file-map', 'data/crowdin/file-map.json'));
const TRANSLATIONS_ROOT = path.resolve(ROOT, argValue('--translations-root', 'data/crowdin'));
const FIXTURE_PATH = argValue('--fixture', '');
const NOW = argValue('--now', new Date().toISOString());
const WRITE = hasArg('--write');
const KEEP_ON_FAILURE = hasArg('--keep-on-failure');
const VERIFY_API = hasArg('--verify-api');

function log(message) {
  console.error(`crowdin languages: ${message}`);
}

function collapse(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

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

/**
 * Count strings that are actually translated (non-empty and different from the
 * source). A file exported at 0% is present but must not make a language ready.
 */
export function countUsableStrings(source, target) {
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
  if (
    source &&
    target &&
    typeof source === 'object' &&
    typeof target === 'object' &&
    !Array.isArray(source) &&
    !Array.isArray(target)
  ) {
    let count = 0;
    for (const [key, value] of Object.entries(target)) {
      if (!(key in source)) continue;
      count += countUsableStrings(source[key], value);
    }
    return count;
  }
  return 0;
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function readFileMap() {
  try {
    return readJson(FILE_MAP_PATH);
  } catch {
    return { projectSlug: 'sca-tid-zeroera', projectId: 950551, sourceLanguage: 'zh-CN', files: [] };
  }
}

function readExisting() {
  try {
    return readJson(METADATA_PATH);
  } catch {
    return null;
  }
}

async function crowdinGet(pathname, token) {
  const response = await fetch(`https://api.crowdin.com${pathname}`, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/json',
      'user-agent': 'ZeroERA-Wiki-Crowdin-Languages'
    }
  });
  if (!response.ok) {
    throw new Error(`Crowdin API ${pathname} returned HTTP ${response.status}`);
  }
  return response.json();
}

function inspectTranslationFiles(entry, directories, fileMap) {
  const files = [];
  for (const fileEntry of fileMap.files ?? []) {
    const relative = translationPathFor(fileEntry);
    let sourceValue = null;
    try {
      sourceValue = readJson(path.resolve(ROOT, fileEntry.source));
    } catch {
      sourceValue = null;
    }
    let found = null;
    for (const directory of directories) {
      const candidate = path.join(TRANSLATIONS_ROOT, directory, relative);
      if (!fs.existsSync(candidate)) continue;
      const stat = fs.statSync(candidate);
      if (!stat.isFile() || stat.size === 0) continue;
      let targetValue;
      try {
        targetValue = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      } catch {
        continue;
      }
      found = {
        directory,
        file: path.relative(ROOT, candidate),
        bytes: stat.size,
        usableStrings: sourceValue === null ? 0 : countUsableStrings(sourceValue, targetValue)
      };
      break;
    }
    files.push({
      crowdinPath: fileEntry.crowdinPath ?? relative,
      translationPath: relative,
      status: found ? 'present' : 'missing',
      ...(found ?? {})
    });
  }
  return files;
}

async function listAll(pathname, token) {
  const items = [];
  let offset = 0;
  const limit = 500;
  for (;;) {
    const separator = pathname.includes('?') ? '&' : '?';
    const payload = await crowdinGet(`${pathname}${separator}limit=${limit}&offset=${offset}`, token);
    const page = (payload.data ?? []).map((item) => item.data ?? item);
    items.push(...page);
    const total = payload.pagination?.total ?? items.length;
    offset += page.length;
    if (page.length === 0 || offset >= total) break;
  }
  return items;
}

async function loadCrowdinData(projectId) {
  if (FIXTURE_PATH) {
    return { ...readJson(path.resolve(ROOT, FIXTURE_PATH)), origin: 'fixture' };
  }
  const token = process.env.CROWDIN_PERSONAL_TOKEN ?? '';
  if (!token) throw new Error('CROWDIN_PERSONAL_TOKEN is not available');
  const projectPayload = await crowdinGet(`/api/v2/projects/${projectId}`, token);
  const project = projectPayload.data ?? projectPayload;
  const languages = await listAll('/api/v2/languages', token);
  let progress = [];
  try {
    progress = await listAll(`/api/v2/projects/${projectId}/languages/progress`, token);
  } catch (error) {
    log(`progress endpoint unavailable (${error.message}); continuing without progress`);
  }
  return { project, languages, progress, origin: 'crowdin-api' };
}

function existingTranslationDirectories() {
  if (!fs.existsSync(TRANSLATIONS_ROOT)) return [];
  return fs
    .readdirSync(TRANSLATIONS_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function buildEntry(language, { sourceLanguage, availableDirectories, fileMap, progressById }) {
  const crowdinId = String(language.id ?? '').trim();
  const websiteLocale = websiteLocaleFor(crowdinId, sourceLanguage);
  const progress = progressById.get(crowdinId) ?? {};
  const entry = {
    crowdinId,
    crowdinLocale: language.locale ? canonicalizeLocale(language.locale) : null,
    twoLettersCode: language.twoLettersCode ?? localeBase(crowdinId),
    threeLettersCode: language.threeLettersCode ?? null,
    websiteLocale,
    nativeName: nativeLanguageName(crowdinId || language.locale),
    englishName: englishLanguageName(crowdinId || language.locale),
    htmlLang: htmlLangFor(crowdinId),
    shortCode: shortCodeFor(crowdinId),
    enabled: true,
    sourceLanguage: false,
    translationProgress: progress.translationProgress ?? null,
    approvalProgress: progress.approvalProgress ?? null,
    words: progress.words ?? null,
    phrases: progress.phrases ?? null
  };
  const directories = translationDirectoriesFor(entry, availableDirectories);
  const files = inspectTranslationFiles(entry, directories, fileMap);
  entry.translationDirectories = directories;
  entry.filesExpected = files.length;
  entry.filesPresent = files.filter((file) => file.status === 'present').length;
  entry.filesMissing = files.filter((file) => file.status === 'missing').map((file) => file.translationPath);
  entry.usableStrings = files.reduce((sum, file) => sum + (file.usableStrings ?? 0), 0);
  entry.translationReady = entry.usableStrings > 0;
  entry.translationComplete =
    entry.filesExpected > 0 &&
    entry.filesPresent === entry.filesExpected &&
    files.every((file) => file.status === 'missing' || (file.usableStrings ?? 0) > 0);
  entry.uiMessages = UI_MESSAGE_LOCALES.includes(localeBase(websiteLocale));
  entry.selectable = entry.enabled && (entry.translationReady || entry.websiteLocale === 'zh');
  entry.translationFiles = files;
  return entry;
}

function buildRegistry(data, existing) {
  const fileMap = readFileMap();
  const project = data.project ?? {};
  const projectId = Number(project.id ?? fileMap.projectId ?? process.env.CROWDIN_PROJECT_ID ?? 950551);
  const projectSlug = String(project.identifier ?? project.name ?? fileMap.projectSlug ?? 'sca-tid-zeroera');
  const sourceLanguageId = String(project.sourceLanguageId ?? fileMap.sourceLanguage ?? 'zh-CN');
  const targetIds = [...new Set((project.targetLanguageIds ?? []).map((value) => String(value).trim()).filter(Boolean))];

  const languageById = new Map((data.languages ?? []).map((language) => [String(language.id), language]));
  const progressById = new Map((data.progress ?? []).map((item) => [String(item.languageId), item]));
  const availableDirectories = existingTranslationDirectories();

  const sourceLanguage = languageById.get(sourceLanguageId) ?? { id: sourceLanguageId };
  const sourceFamily = languageFamilyKey(sourceLanguageId);
  const sourceEntry = {
    crowdinId: sourceLanguageId,
    crowdinLocale: sourceLanguage.locale ? canonicalizeLocale(sourceLanguage.locale) : null,
    websiteLocale: 'zh',
    nativeName: nativeLanguageName(sourceLanguageId || sourceLanguage.locale),
    englishName: englishLanguageName(sourceLanguageId || sourceLanguage.locale),
    htmlLang: htmlLangFor(sourceLanguageId),
    role: 'source'
  };

  const rawTargets = targetIds
    .filter((id) => languageFamilyKey(id) !== sourceFamily)
    .map((id) =>
      buildEntry(languageById.get(id) ?? { id }, {
        sourceLanguage: sourceLanguageId,
        availableDirectories,
        fileMap,
        progressById
      })
    );
  const targetLanguages = dedupeLanguageEntries(rawTargets);

  const selectable = targetLanguages.filter((entry) => entry.selectable);
  const registry = {
    schemaVersion: 1,
    generatedAt: NOW,
    generator: 'scripts/crowdin/sync-languages.mjs',
    source: data.origin === 'fixture' ? 'fixture' : 'crowdin-api',
    apiVerifiedAt: data.origin === 'fixture' ? null : NOW,
    project: {
      id: projectId,
      slug: projectSlug,
      name: project.name ?? null,
      sourceLanguage: sourceEntry,
      targetLanguages,
      counts: {
        configuredTargetLanguages: targetLanguages.length,
        translationReadyLanguages: targetLanguages.filter((entry) => entry.translationReady).length,
        selectableTargetLanguages: selectable.length,
        websiteLocales: selectable.length + 1
      },
      duplicates: targetLanguages
        .filter((entry) => (entry.mergedFrom ?? []).length > 0)
        .map((entry) => ({ kept: entry.crowdinId, merged: entry.mergedFrom })),
      sourceLanguageExcludedFromTargets: targetIds.length - rawTargets.length,
      uiMessageLocales: UI_MESSAGE_LOCALES
    }
  };

  if (existing?.project?.sourceLanguage && !registry.project.sourceLanguage.crowdinLocale) {
    registry.project.sourceLanguage.crowdinLocale = existing.project.sourceLanguage.crowdinLocale ?? null;
  }
  if (existing?.lastSuccessfulSyncAt) registry.lastSuccessfulSyncAt = existing.lastSuccessfulSyncAt;
  return registry;
}

export function registrySignature(registry) {
  const project = registry?.project ?? {};
  return JSON.stringify({
    source: registry?.source ?? null,
    sourceLanguage: project.sourceLanguage?.crowdinId ?? null,
    targets: (project.targetLanguages ?? []).map((entry) => ({
      id: entry.crowdinId,
      locale: entry.crowdinLocale ?? null,
      websiteLocale: entry.websiteLocale,
      nativeName: entry.nativeName,
      enabled: entry.enabled !== false,
      ready: entry.translationReady === true,
      usableStrings: entry.usableStrings ?? 0,
      filesPresent: entry.filesPresent,
      filesExpected: entry.filesExpected
    })),
    duplicates: project.duplicates ?? [],
    excluded: project.sourceLanguageExcludedFromTargets ?? 0
  });
}

async function main() {
  const fileMap = readFileMap();
  const projectId = process.env.CROWDIN_PROJECT_ID || String(fileMap.projectId ?? 950551);
  const existing = readExisting();

  let data;
  try {
    data = await loadCrowdinData(projectId);
  } catch (error) {
    log(error.message);
    if (KEEP_ON_FAILURE && existing) {
      log('keeping the last valid language registry; no file was written');
      console.log(JSON.stringify({ written: false, kept: path.relative(ROOT, METADATA_PATH), reason: error.message }));
      return 0;
    }
    return 1;
  }

  if (VERIFY_API && data.origin === 'fixture') {
    log('--verify-api cannot be combined with --fixture');
    return 1;
  }

  const registry = buildRegistry(data, existing);
  const unchanged = existing && registrySignature(existing) === registrySignature(registry);
  if (WRITE && unchanged) {
    log('language registry is unchanged; not writing a timestamp-only change');
    console.log(
      JSON.stringify({
        written: false,
        changed: false,
        source: registry.source,
        configuredTargetLanguages: registry.project.counts.configuredTargetLanguages
      })
    );
    return 0;
  }
  if (WRITE) {
    fs.mkdirSync(path.dirname(METADATA_PATH), { recursive: true });
    const temporary = `${METADATA_PATH}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify(registry, null, 2)}\n`);
    fs.renameSync(temporary, METADATA_PATH);
    if (data.origin !== 'fixture') {
      const pointer = path.join(path.dirname(METADATA_PATH), 'last-successful-sync.json');
      fs.writeFileSync(
        pointer,
        `${JSON.stringify({ generatedAt: NOW, projectId: registry.project.id, source: registry.source }, null, 2)}\n`
      );
    }
  }

  const summary = {
    written: WRITE,
    source: registry.source,
    projectId: registry.project.id,
    sourceLanguage: registry.project.sourceLanguage.crowdinId,
    configuredTargetLanguages: registry.project.counts.configuredTargetLanguages,
    translationReadyLanguages: registry.project.counts.translationReadyLanguages,
    selectableTargetLanguages: registry.project.counts.selectableTargetLanguages,
    languages: registry.project.targetLanguages.map((entry) => ({
      id: entry.crowdinId,
      locale: entry.crowdinLocale,
      websiteLocale: entry.websiteLocale,
      ready: entry.translationReady,
      files: `${entry.filesPresent}/${entry.filesExpected}`,
      usableStrings: entry.usableStrings
    }))
  };
  console.log(JSON.stringify(summary, null, 2));
  return 0;
}

process.exitCode = await main();
