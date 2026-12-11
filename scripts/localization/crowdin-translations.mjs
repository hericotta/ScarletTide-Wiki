#!/usr/bin/env node
/**
 * Load approved Crowdin translation files for every language present in
 * data/crowdin and turn them into lookup maps used by scripts/build-data.mjs.
 *
 * - TextMap files (object roots) provide direct key lookups.
 * - Game-table arrays are matched by their identity field when Crowdin kept
 *   it, otherwise positionally; string fields provide exact-source-text
 *   lookups so shared strings can be reused safely.
 * - A malformed or empty file is reported and skipped. It never deletes a
 *   previously valid translation and never aborts the whole build.
 */
import fs from 'node:fs';
import path from 'node:path';

import {
  languageFamilyKey,
  translationDirectoriesFor,
  translationPathFor
} from './language-registry.mjs';

function collapse(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Punctuation/whitespace-insensitive form used to recognise source echoes.
 * Crowdin exports untranslated entries as the source text, sometimes with
 * normalized punctuation (":" vs "："), so exact equality is not enough.
 */
function echoKey(value) {
  return String(value ?? '')
    .replace(/[\s\p{P}\p{S}]/gu, '')
    .toLowerCase();
}

function isSourceEcho(source, target) {
  const sourceKey = echoKey(source);
  return sourceKey !== '' && sourceKey === echoKey(target);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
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

function addText(textIndex, source, target) {
  const key = collapse(source);
  const value = typeof target === 'string' ? target.trim() : '';
  if (!key || !value || key === collapse(value)) return;
  if (!textIndex.has(key)) textIndex.set(key, new Set());
  textIndex.get(key).add(value);
}

function finalizeTextIndex(textIndex) {
  const byText = new Map();
  let ambiguous = 0;
  for (const [source, targets] of textIndex) {
    if (targets.size === 1) byText.set(source, [...targets][0]);
    else ambiguous += 1;
  }
  return { byText, ambiguous };
}

function mergeObjectTranslation({ source, target, byKey, textIndex, stats }) {
  for (const [key, value] of Object.entries(target)) {
    if (!(key in source)) {
      stats.unknownKeys += 1;
      continue;
    }
    if (typeof value !== 'string' || !value.trim()) {
      stats.emptyValues += 1;
      continue;
    }
    if (collapse(value) === collapse(source[key]) || isSourceEcho(source[key], value)) {
      stats.untranslatedValues += 1;
      continue;
    }
    byKey.set(key, value);
    addText(textIndex, source[key], value);
    stats.strings += 1;
  }
}

function mergeArrayTranslation({ source, target, byKey, textIndex, stats, label }) {
  const idField = commonIdField(source) ?? commonIdField(target);
  const targetIdsUsable =
    idField &&
    target.every(
      (row) => row && typeof row === 'object' && row[idField] !== undefined && String(row[idField]).trim() !== ''
    ) &&
    new Set(target.map((row) => String(row[idField]))).size === target.length;
  const sourceById = new Map();
  if (idField && targetIdsUsable) {
    for (const row of source) sourceById.set(String(row[idField]), row);
  }
  const length = Math.min(source.length, target.length);
  for (let index = 0; index < length; index += 1) {
    const sourceRow = source[index];
    const targetRow = target[index];
    if (!sourceRow || !targetRow || typeof sourceRow !== 'object' || typeof targetRow !== 'object') continue;
    const matched =
      idField && targetIdsUsable
        ? sourceById.get(String(targetRow[idField])) ?? null
        : sourceRow;
    if (!matched) continue;
    for (const [field, value] of Object.entries(targetRow)) {
      if (!(field in matched)) continue;
      if (typeof value !== 'string' || !value.trim()) continue;
      if (typeof matched[field] === 'string') {
        if (collapse(value) === collapse(matched[field]) || isSourceEcho(matched[field], value)) continue;
        addText(textIndex, matched[field], value);
      }
      byKey.set(`${label}:${matched[idField] ?? index}:${field}`, value);
      stats.strings += 1;
    }
  }
  if (target.length !== source.length) stats.lengthMismatch += 1;
}

/**
 * @returns {{
 *   entries: Array<object>,
 *   byWebsiteLocale: Map<string, object>,
 *   files: Array<object>,
 *   warnings: string[]
 * }}
 */
export function loadCrowdinTranslations({ root, fileMap, metadata, sourceTextMap }) {
  const translationsRoot = path.resolve(root, fileMap.translationRoot ?? 'data/crowdin');
  const availableDirectories = fs.existsSync(translationsRoot)
    ? fs
        .readdirSync(translationsRoot, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort()
    : [];
  const sourceLanguage = metadata?.project?.sourceLanguage?.crowdinId ?? fileMap.sourceLanguage ?? 'zh-CN';
  const sourceFamily = languageFamilyKey(sourceLanguage);

  const rawEntries = metadata?.project?.targetLanguages?.length
    ? metadata.project.targetLanguages
    : availableDirectories.map((directory) => ({ crowdinId: directory, websiteLocale: directory }));

  const entries = [];
  const files = [];
  const warnings = [];
  const seenFamilies = new Set();
  for (const entry of rawEntries) {
    if (languageFamilyKey(entry.crowdinId) === sourceFamily) {
      warnings.push(`Crowdin translation entry ${entry.crowdinId} is the source language and was ignored.`);
      continue;
    }
    const family = languageFamilyKey(entry.websiteLocale ?? entry.crowdinId);
    if (seenFamilies.has(family)) {
      warnings.push(`Crowdin language ${entry.crowdinId} duplicates ${family}; only the first entry is used.`);
      continue;
    }
    seenFamilies.add(family);

    const directories = translationDirectoriesFor(entry, availableDirectories);
    const byKey = new Map();
    const textIndex = new Map();
    const stats = {
      filesPresent: 0,
      filesParsed: 0,
      filesInvalid: 0,
      strings: 0,
      unknownKeys: 0,
      emptyValues: 0,
      untranslatedValues: 0,
      lengthMismatch: 0
    };

    for (const fileEntry of fileMap.files ?? []) {
      const relative = translationPathFor(fileEntry);
      let file = null;
      for (const directory of directories) {
        const candidate = path.join(translationsRoot, directory, relative);
        if (fs.existsSync(candidate)) {
          file = candidate;
          break;
        }
      }
      if (!file) continue;
      stats.filesPresent += 1;
      try {
        const source = readJson(path.resolve(root, fileEntry.source));
        const target = readJson(file);
        if (
          source &&
          target &&
          typeof source === 'object' &&
          typeof target === 'object' &&
          !Array.isArray(source) &&
          !Array.isArray(target)
        ) {
          mergeObjectTranslation({ source, target, byKey, textIndex, stats });
        } else if (Array.isArray(source) && Array.isArray(target)) {
          const label = path.basename(fileEntry.source, '.json');
          mergeArrayTranslation({ source, target, byKey, textIndex, stats, label });
        } else {
          warnings.push(`Crowdin file ${path.relative(root, file)} has an unsupported JSON shape.`);
          stats.filesInvalid += 1;
          continue;
        }
        stats.filesParsed += 1;
        files.push({
          locale: entry.crowdinId,
          websiteLocale: entry.websiteLocale,
          file: path.relative(root, file),
          status: 'parsed'
        });
      } catch (error) {
        stats.filesInvalid += 1;
        warnings.push(
          `Crowdin file ${path.relative(root, file)} could not be parsed (${error instanceof Error ? error.message : String(error)}); it was skipped, not deleted.`
        );
        files.push({
          locale: entry.crowdinId,
          websiteLocale: entry.websiteLocale,
          file: path.relative(root, file),
          status: 'invalid'
        });
      }
    }

    const { byText, ambiguous } = finalizeTextIndex(textIndex);
    const resolved = {
      crowdinId: entry.crowdinId,
      websiteLocale: entry.websiteLocale,
      nativeName: entry.nativeName ?? null,
      directories,
      byKey,
      byText,
      stats: { ...stats, textKeys: byText.size, ambiguousTexts: ambiguous },
      sourceLanguage,
      sourceTextMap
    };
    entries.push(resolved);
  }

  const byWebsiteLocale = new Map();
  for (const entry of entries) {
    const existing = byWebsiteLocale.get(entry.websiteLocale);
    if (!existing || entry.stats.strings > existing.stats.strings) {
      byWebsiteLocale.set(entry.websiteLocale, entry);
    }
  }
  return { entries, byWebsiteLocale, files, warnings };
}
