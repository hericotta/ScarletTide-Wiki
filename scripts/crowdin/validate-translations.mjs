#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  canonicalizeLocale,
  languageFamilyKey,
  translationDirectoriesFor,
  translationPathFor,
  websiteLocaleFor
} from '../localization/language-registry.mjs';

const ROOT = process.cwd();
const SECRET_PATTERN =
  /(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/;
const PLACEHOLDER_PATTERNS = [
  /\{[A-Za-z0-9_]+\}/g,
  /%[0-9]*\$?[sdif]/g,
  /%[A-Za-z_]+%/g,
  /\$\{[A-Za-z0-9_]+\}/g
];

export function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function decodeUtf8(buffer) {
  return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
}

export function extractPlaceholders(text) {
  const found = [];
  for (const pattern of PLACEHOLDER_PATTERNS) {
    for (const match of String(text).matchAll(pattern)) found.push(match[0]);
  }
  return found.sort();
}

export function extractHtmlTags(text) {
  return [
    ...new Set(
      [...String(text).matchAll(/<\/?([A-Za-z][A-Za-z0-9-]*)\b/g)].map((match) =>
        match[1].toLowerCase()
      )
    )
  ].sort();
}

function issue(issues, severity, code, pointer, message) {
  issues.push({ severity, code, pointer, message });
}

export function validateValue(source, target, pointer = '', issues = [], stats = {}) {
  if (target === undefined) return { issues, stats };

  if (source === null) {
    if (target !== null) issue(issues, 'error', 'TYPE_MISMATCH', pointer, 'expected null');
    return { issues, stats };
  }

  if (Array.isArray(source)) {
    if (!Array.isArray(target)) {
      issue(issues, 'error', 'TYPE_MISMATCH', pointer, 'expected array');
      return { issues, stats };
    }
    const idField = commonIdField(source);
    const sourceIds = idField
      ? source.map((item) => (item && typeof item === 'object' ? item[idField] : undefined))
      : [];
    const targetIds = idField
      ? target.map((item) => (item && typeof item === 'object' ? item[idField] : undefined))
      : [];
    const sourceIdsUnique =
      idField && new Set(sourceIds.map((id) => String(id))).size === sourceIds.length;
    const targetIdsUsable =
      idField &&
      targetIds.every((id) => id !== undefined && id !== null && String(id).trim() !== '') &&
      new Set(targetIds.map((id) => String(id))).size === targetIds.length;
    if (idField && (!sourceIdsUnique || !targetIdsUsable)) {
      // Crowdin's JSON exporter can drop numeric identity fields from arrays.
      // Fall back to positional comparison instead of inventing duplicate-ID
      // errors, and record that identity matching was unavailable.
      issue(
        issues,
        'warning',
        'ARRAY_IDENTITY_UNAVAILABLE',
        pointer,
        !sourceIdsUnique ? 'source IDs are not unique' : 'translation IDs are missing or duplicated'
      );
      if (target.length !== source.length) {
        issue(
          issues,
          'error',
          'ARRAY_LENGTH_MISMATCH',
          pointer,
          `source ${source.length}, translation ${target.length}`
        );
      }
      const length = Math.min(source.length, target.length);
      for (let index = 0; index < length; index += 1) {
        validateValue(source[index], target[index], `${pointer}[${index}]`, issues, stats);
      }
      return { issues, stats };
    }
    if (idField) {
      const sourceById = new Map();
      for (const [index, item] of source.entries()) {
        if (item && typeof item === 'object' && item[idField] !== undefined) {
          sourceById.set(String(item[idField]), { item, index });
        }
      }
      const seen = new Set();
      const matched = new Set();
      for (const [index, item] of target.entries()) {
        if (!item || typeof item !== 'object' || item[idField] === undefined) {
          issue(
            issues,
            'error',
            'ARRAY_ID_MISSING',
            `${pointer}[${index}]`,
            `missing identity field ${idField}`
          );
          continue;
        }
        const id = String(item[idField]);
        if (seen.has(id)) {
          issue(issues, 'error', 'ARRAY_DUPLICATE_ID', `${pointer}[${id}]`, 'duplicate ID');
          continue;
        }
        seen.add(id);
        const match = sourceById.get(id);
        if (!match) {
          issue(issues, 'error', 'ARRAY_UNKNOWN_ID', `${pointer}[${id}]`, 'ID not in source');
          continue;
        }
        matched.add(id);
        validateValue(match.item, item, `${pointer}[${id}]`, issues, stats);
      }
      stats.missingRecords =
        (stats.missingRecords ?? 0) + Math.max(0, sourceById.size - matched.size);
    } else {
      if (target.length !== source.length) {
        issue(
          issues,
          'error',
          'ARRAY_LENGTH_MISMATCH',
          pointer,
          `source ${source.length}, translation ${target.length}`
        );
      }
      const length = Math.min(source.length, target.length);
      for (let index = 0; index < length; index += 1) {
        validateValue(source[index], target[index], `${pointer}[${index}]`, issues, stats);
      }
    }
    return { issues, stats };
  }

  if (typeof source === 'object') {
    if (!target || typeof target !== 'object' || Array.isArray(target)) {
      issue(issues, 'error', 'TYPE_MISMATCH', pointer, 'expected object');
      return { issues, stats };
    }
    for (const key of Object.keys(target)) {
      if (!(key in source)) {
        issue(issues, 'error', 'UNKNOWN_KEY', `${pointer}/${key}`, 'key not in source');
        continue;
      }
      validateValue(source[key], target[key], `${pointer}/${key}`, issues, stats);
    }
    stats.missingKeys =
      (stats.missingKeys ?? 0) + Object.keys(source).filter((key) => !(key in target)).length;
    return { issues, stats };
  }

  if (typeof source === 'string') {
    if (typeof target !== 'string') {
      issue(issues, 'error', 'TYPE_MISMATCH', pointer, 'expected string');
      return { issues, stats };
    }
    stats.translatedStrings = (stats.translatedStrings ?? 0) + 1;
    if (target === '' && source.trim()) {
      // Crowdin emits every array field; an empty string means "not
      // translated", which is counted rather than treated as corruption.
      stats.missingKeys = (stats.missingKeys ?? 0) + 1;
      return { issues, stats };
    }
    if (source.trim() && !target.trim()) {
      issue(issues, 'error', 'EMPTY_TRANSLATION', pointer, 'empty translation');
    }
    if (target.includes('\u0000')) {
      issue(issues, 'error', 'NUL_CHARACTER', pointer, 'translation contains NUL');
    }
    if (SECRET_PATTERN.test(target)) {
      issue(issues, 'error', 'SECRET_LIKE_VALUE', pointer, 'translation looks like a credential');
    }
    if (/<script\b/i.test(target) || /javascript:/i.test(target)) {
      issue(issues, 'error', 'UNSAFE_HTML', pointer, 'script or javascript: URL');
    }
    const sourcePlaceholders = extractPlaceholders(source);
    const targetPlaceholders = extractPlaceholders(target);
    if (sourcePlaceholders.join('\u0000') !== targetPlaceholders.join('\u0000')) {
      issue(
        issues,
        'warning',
        'PLACEHOLDER_MISMATCH',
        pointer,
        `source [${sourcePlaceholders.join(', ')}], translation [${targetPlaceholders.join(', ')}]`
      );
    }
    const sourceTags = extractHtmlTags(source);
    const targetTags = extractHtmlTags(target);
    for (const tag of targetTags) {
      if (!sourceTags.includes(tag)) {
        issue(issues, 'error', 'UNEXPECTED_HTML_TAG', pointer, `translation adds <${tag}>`);
      }
    }
    if (source.length > 40 && target.length < source.length * 0.2) {
      issue(issues, 'warning', 'POSSIBLE_TRUNCATION', pointer, 'translation is much shorter');
    }
    return { issues, stats };
  }

  if (typeof source !== typeof target) {
    // Crowdin's JSON exporter stringifies scalar array fields.
    if (typeof target === 'string' && target === '') {
      stats.missingKeys = (stats.missingKeys ?? 0) + 1;
      return { issues, stats };
    }
    if (
      (typeof source === 'number' && typeof target === 'string' && target.trim() !== '' && Number.isFinite(Number(target))) ||
      (typeof source === 'boolean' && typeof target === 'string' && /^(true|false)$/i.test(target.trim()))
    ) {
      return { issues, stats };
    }
    issue(
      issues,
      'error',
      'TYPE_MISMATCH',
      pointer,
      `source ${typeof source}, translation ${typeof target}`
    );
  }
  return { issues, stats };
}

function commonIdField(rows) {
  if (!rows.length || !rows.every((row) => row && typeof row === 'object' && !Array.isArray(row))) {
    return null;
  }
  for (const candidate of ['ID', 'id', 'Key', 'key']) {
    if (rows.every((row) => row[candidate] !== undefined)) return candidate;
  }
  return null;
}

function readJson(file) {
  const buffer = fs.readFileSync(file);
  const text = decodeUtf8(buffer).replace(/^\uFEFF/, '');
  return { value: JSON.parse(text), buffer, text };
}

export function validateFilePair({ sourcePath, translationPath, crowdinPath }) {
  const issues = [];
  const stats = {};
  const source = readJson(sourcePath);
  const translation = readJson(translationPath);
  validateValue(source.value, translation.value, '', issues, stats);
  return {
    crowdinPath,
    source: sourcePath,
    translation: translationPath,
    sourceSha256: sha256(source.buffer),
    translationSha256: sha256(translation.buffer),
    stats,
    issues
  };
}

function argValue(args, name, fallback) {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}

export function loadLanguageEntries({ fileMap, translationsRoot, metadataPath }) {
  const availableDirectories = fs.existsSync(translationsRoot)
    ? fs
        .readdirSync(translationsRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
    : [];
  const metadata =
    metadataPath && fs.existsSync(metadataPath)
      ? JSON.parse(fs.readFileSync(metadataPath, 'utf8'))
      : null;
  const sourceLanguage =
    metadata?.project?.sourceLanguage?.crowdinId ?? fileMap.sourceLanguage ?? 'zh-CN';
  const sourceFamily = languageFamilyKey(sourceLanguage);
  const rawEntries = metadata?.project?.targetLanguages?.length
    ? metadata.project.targetLanguages.map((entry) => ({
        crowdinId: entry.crowdinId,
        websiteLocale: entry.websiteLocale,
        crowdinLocale: entry.crowdinLocale,
        twoLettersCode: entry.twoLettersCode,
        nativeName: entry.nativeName,
        enabled: entry.enabled !== false,
        translationDirectories:
          Array.isArray(entry.translationDirectories) && entry.translationDirectories.length
            ? entry.translationDirectories
            : translationDirectoriesFor(entry, availableDirectories)
      }))
    : (Array.isArray(fileMap.targetLanguages) ? fileMap.targetLanguages : availableDirectories).map(
        (id) => {
          const crowdinId = String(id);
          const websiteLocale = websiteLocaleFor(crowdinId, sourceLanguage);
          return {
            crowdinId,
            websiteLocale,
            crowdinLocale: null,
            twoLettersCode: null,
            nativeName: crowdinId,
            enabled: true,
            translationDirectories: translationDirectoriesFor(
              { crowdinId, websiteLocale },
              availableDirectories
            )
          };
        }
      );

  const entries = [];
  const duplicates = [];
  const excludedSourceLanguages = [];
  const byFamily = new Map();
  for (const entry of rawEntries) {
    if (languageFamilyKey(entry.crowdinId) === sourceFamily) {
      excludedSourceLanguages.push(entry.crowdinId);
      continue;
    }
    const family = languageFamilyKey(entry.websiteLocale ?? entry.crowdinId);
    if (byFamily.has(family)) {
      duplicates.push({ kept: byFamily.get(family).crowdinId, merged: entry.crowdinId });
      continue;
    }
    byFamily.set(family, entry);
    entries.push(entry);
  }
  return {
    metadata,
    metadataPath,
    sourceLanguage,
    sourceFamily,
    entries,
    availableDirectories,
    duplicates,
    excludedSourceLanguages
  };
}

export function runCli(argv = process.argv.slice(2)) {
  const fileMapPath = path.resolve(ROOT, argValue(argv, '--file-map', 'data/crowdin/file-map.json'));
  const fileMap = JSON.parse(fs.readFileSync(fileMapPath, 'utf8'));
  const translationsRoot = path.resolve(
    ROOT,
    argValue(argv, '--translations-root', fileMap.translationRoot ?? 'data/crowdin')
  );
  const metadataPath = path.resolve(
    ROOT,
    argValue(argv, '--metadata', 'data/localization/languages.json')
  );
  const reportPath = argValue(argv, '--report', '');
  const requestedLocale = argValue(argv, '--locale', '');
  const { metadata, sourceLanguage, entries, duplicates, excludedSourceLanguages } =
    loadLanguageEntries({ fileMap, translationsRoot, metadataPath });
  const requested = canonicalizeLocale(requestedLocale);
  const selected = requested
    ? entries.filter((entry) =>
        [entry.crowdinId, entry.websiteLocale, entry.crowdinLocale]
          .filter(Boolean)
          .some((value) => canonicalizeLocale(value) === requested)
      )
    : entries;
  if (requestedLocale && selected.length === 0) {
    console.error(
      `Unknown locale ${requestedLocale}; configured: ${entries.map((entry) => entry.crowdinId).join(', ')}`
    );
    return 2;
  }
  if (selected.length === 0) {
    console.error('No target languages are configured in the language registry or translation root');
    return 2;
  }

  const files = [];
  for (const entry of selected) {
    const directories =
      entry.translationDirectories?.length
        ? entry.translationDirectories
        : translationDirectoriesFor(entry, []);
    for (const fileEntry of fileMap.files ?? []) {
      const sourcePath = path.resolve(ROOT, fileEntry.source);
      const relative = translationPathFor(fileEntry);
      let translationPath = null;
      for (const directory of directories) {
        const candidate = path.resolve(translationsRoot, directory, relative);
        if (fs.existsSync(candidate)) {
          translationPath = candidate;
          break;
        }
      }
      const base = {
        locale: entry.crowdinId,
        websiteLocale: entry.websiteLocale,
        crowdinLocale: entry.crowdinLocale ?? null,
        crowdinPath: fileEntry.crowdinPath,
        source: fileEntry.source
      };
      if (!translationPath) {
        files.push({
          ...base,
          translation: relative,
          directories,
          status: 'untranslated',
          stats: {},
          issues: []
        });
        continue;
      }
      try {
        const result = validateFilePair({
          sourcePath,
          translationPath,
          crowdinPath: fileEntry.crowdinPath
        });
        files.push({
          ...base,
          ...result,
          source: path.relative(ROOT, sourcePath),
          translation: path.relative(ROOT, translationPath),
          status: result.issues.some((item) => item.severity === 'error') ? 'invalid' : 'valid'
        });
      } catch (error) {
        files.push({
          ...base,
          translation: path.relative(ROOT, translationPath),
          status: 'invalid',
          stats: {},
          issues: [
            {
              severity: 'error',
              code: 'FILE_PARSE_ERROR',
              pointer: '',
              message: error instanceof Error ? error.message : String(error)
            }
          ]
        });
      }
    }
  }

  const localeSummaries = {};
  for (const entry of selected) {
    const localeFiles = files.filter((file) => file.locale === entry.crowdinId);
    localeSummaries[entry.crowdinId] = {
      websiteLocale: entry.websiteLocale,
      crowdinLocale: entry.crowdinLocale ?? null,
      directories: entry.translationDirectories ?? [],
      files: localeFiles.length,
      valid: localeFiles.filter((file) => file.status === 'valid').length,
      untranslated: localeFiles.filter((file) => file.status === 'untranslated').length,
      invalid: localeFiles.filter((file) => file.status === 'invalid').length,
      errors: localeFiles
        .flatMap((file) => file.issues)
        .filter((item) => item.severity === 'error').length,
      warnings: localeFiles
        .flatMap((file) => file.issues)
        .filter((item) => item.severity === 'warning').length
    };
  }
  const summary = {
    locales: selected.length,
    websiteLocales: new Set(selected.map((entry) => entry.websiteLocale)).size,
    files: files.length,
    valid: files.filter((file) => file.status === 'valid').length,
    untranslated: files.filter((file) => file.status === 'untranslated').length,
    invalid: files.filter((file) => file.status === 'invalid').length,
    errors: Object.values(localeSummaries).reduce((sum, item) => sum + item.errors, 0),
    warnings: Object.values(localeSummaries).reduce((sum, item) => sum + item.warnings, 0)
  };
  const report = {
    generatedAt: new Date().toISOString(),
    projectSlug: metadata?.project?.slug ?? fileMap.projectSlug,
    sourceLanguage,
    targetLanguages: selected.map((entry) => entry.crowdinId),
    websiteLocales: [...new Set(selected.map((entry) => entry.websiteLocale))],
    languageRegistry: metadata ? path.relative(ROOT, metadataPath) : null,
    excludedSourceLanguages,
    duplicateLocales: duplicates,
    translationsRoot: path.relative(ROOT, translationsRoot),
    summary,
    locales: localeSummaries,
    valid: summary.errors === 0,
    files
  };

  if (reportPath) {
    fs.mkdirSync(path.dirname(path.resolve(ROOT, reportPath)), { recursive: true });
    fs.writeFileSync(path.resolve(ROOT, reportPath), `${JSON.stringify(report, null, 2)}\n`);
  }

  for (const file of files) {
    console.log(`${file.locale} ${file.status.padEnd(12)} ${file.crowdinPath}`);
    for (const item of file.issues) {
      console.log(`  ${item.severity} ${item.code} ${item.pointer}: ${item.message}`);
    }
  }
  console.log(JSON.stringify({ summary, locales: localeSummaries }));
  return summary.errors === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = runCli();
}
