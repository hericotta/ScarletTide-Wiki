#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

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
        'error',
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

export function runCli(argv = process.argv.slice(2)) {
  const fileMapPath = path.resolve(ROOT, argValue(argv, '--file-map', 'data/crowdin/file-map.json'));
  const fileMap = JSON.parse(fs.readFileSync(fileMapPath, 'utf8'));
  const translationsRoot = path.resolve(
    ROOT,
    argValue(argv, '--translations-root', fileMap.translationRoot ?? 'data/crowdin')
  );
  const reportPath = argValue(argv, '--report', '');
  const requestedLocale = argValue(argv, '--locale', '');
  const allLocales = Array.isArray(fileMap.targetLanguages) ? fileMap.targetLanguages.map(String) : [];
  const locales = requestedLocale ? allLocales.filter((locale) => locale === requestedLocale) : allLocales;
  if (requestedLocale && locales.length === 0) {
    console.error(`Unknown locale ${requestedLocale}; configured: ${allLocales.join(', ')}`);
    return 2;
  }
  if (locales.length === 0) {
    console.error('No target locales are configured in file-map.json');
    return 2;
  }

  const files = [];
  for (const locale of locales) {
    for (const entry of fileMap.files ?? []) {
      const sourcePath = path.resolve(ROOT, entry.source);
      const translationPath = path.resolve(
        translationsRoot,
        locale,
        entry.crowdinPath.replace(/^\/+/, '')
      );
      if (!fs.existsSync(translationPath)) {
        files.push({
          locale,
          crowdinPath: entry.crowdinPath,
          source: entry.source,
          translation: path.relative(ROOT, translationPath),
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
          crowdinPath: entry.crowdinPath
        });
        files.push({
          ...result,
          locale,
          source: path.relative(ROOT, sourcePath),
          translation: path.relative(ROOT, translationPath),
          status: result.issues.some((item) => item.severity === 'error') ? 'invalid' : 'valid'
        });
      } catch (error) {
        files.push({
          locale,
          crowdinPath: entry.crowdinPath,
          source: entry.source,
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
  for (const locale of locales) {
    const localeFiles = files.filter((file) => file.locale === locale);
    localeSummaries[locale] = {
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
    locales: locales.length,
    files: files.length,
    valid: files.filter((file) => file.status === 'valid').length,
    untranslated: files.filter((file) => file.status === 'untranslated').length,
    invalid: files.filter((file) => file.status === 'invalid').length,
    errors: Object.values(localeSummaries).reduce((sum, item) => sum + item.errors, 0),
    warnings: Object.values(localeSummaries).reduce((sum, item) => sum + item.warnings, 0)
  };
  const report = {
    generatedAt: new Date().toISOString(),
    projectSlug: fileMap.projectSlug,
    sourceLanguage: fileMap.sourceLanguage,
    targetLanguages: locales,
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
