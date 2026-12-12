#!/usr/bin/env node
/**
 * Locale normalization and language-registry helpers shared by the Crowdin
 * sync scripts, the translation validator, and the data builder.
 *
 * This module deliberately contains no language list. The only locale list is
 * UI_MESSAGE_LOCALES, which describes which UI message catalogues ship in
 * src/lib/i18n.ts. It is not a list of Crowdin languages.
 */

export const UI_MESSAGE_LOCALES = ['vi', 'en', 'zh'];
export const SOURCE_WEBSITE_LOCALE = 'zh';

// Legacy ISO 639 aliases that can otherwise create duplicate language entries.
const LANGUAGE_ALIASES = new Map([
  ['in', 'id'],
  ['iw', 'he'],
  ['ji', 'yi'],
  ['jw', 'jv'],
  ['mo', 'ro'],
  ['sh', 'sr-Latn'],
  ['tl', 'fil']
]);

/**
 * Canonicalize a Crowdin/BCP-47 locale without adding or removing languages.
 * Examples: "vi_vn" -> "vi-VN", "ZH-cn" -> "zh-CN", "en" -> "en".
 */
export function canonicalizeLocale(value) {
  if (value === null || value === undefined) return '';
  const raw = String(value).trim().replace(/_/g, '-');
  if (!raw) return '';
  const parts = raw.split('-').filter(Boolean);
  if (parts.length === 0) return '';
  const language = (LANGUAGE_ALIASES.get(parts[0].toLowerCase()) ?? parts[0]).toLowerCase();
  const rest = parts.slice(1).map((part) => {
    if (/^[A-Za-z]{4}$/.test(part)) return part[0].toUpperCase() + part.slice(1).toLowerCase();
    if (/^[A-Za-z]{2}$/.test(part) || /^\d{3}$/.test(part)) return part.toUpperCase();
    return part.toLowerCase();
  });
  return [language, ...rest].join('-');
}

export function localeBase(value) {
  return canonicalizeLocale(value).split('-')[0] ?? '';
}

/**
 * Collapse regional/script spellings that denote the same translation family.
 * Simplified Chinese and Traditional Chinese stay distinct.
 */
export function languageFamilyKey(value) {
  const canonical = canonicalizeLocale(value);
  if (!canonical) return '';
  const base = localeBase(canonical);
  if (base === 'zh') {
    if (/-(hant|tw|hk|mo)\b/i.test(canonical)) return 'zh-hant';
    return 'zh-hans';
  }
  if (UI_MESSAGE_LOCALES.includes(base)) return base;
  return canonical;
}

/**
 * Map a Crowdin language id/locale to the locale the website stores in its
 * cookie. Regional variants of languages that have a UI catalogue collapse to
 * that catalogue; all other languages keep their normalized locale so that
 * two Crowdin languages can never be counted as one by accident.
 */
export function websiteLocaleFor(crowdinCode, sourceLanguage) {
  const canonical = canonicalizeLocale(crowdinCode);
  if (!canonical) return '';
  const sourceFamily = languageFamilyKey(sourceLanguage);
  if (sourceFamily && languageFamilyKey(canonical) === sourceFamily) {
    return SOURCE_WEBSITE_LOCALE;
  }
  const base = localeBase(canonical);
  if (base === 'en' || base === 'vi') return base;
  return canonical;
}

/** Locale whose UI message catalogue should be used, with English fallback. */
export function messageLocaleFor(websiteLocale) {
  const canonical = canonicalizeLocale(websiteLocale);
  const base = localeBase(canonical);
  if (UI_MESSAGE_LOCALES.includes(base)) return base;
  return 'en';
}

export function htmlLangFor(code) {
  const family = languageFamilyKey(code);
  if (family === 'zh-hans') return 'zh-Hans';
  if (family === 'zh-hant') return 'zh-Hant';
  return canonicalizeLocale(code) || 'en';
}

export function shortCodeFor(code) {
  const canonical = canonicalizeLocale(code);
  return (localeBase(canonical) || 'en').toUpperCase();
}

export function codeLabelFor(code) {
  return canonicalizeLocale(code);
}

function displayNames(locale, code) {
  try {
    const names = new Intl.DisplayNames([locale], { type: 'language', fallback: 'code' });
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

/** Native name, e.g. "Tiếng Việt" for vi and "简体中文" for zh-CN. */
export function nativeLanguageName(code) {
  const canonical = canonicalizeLocale(code) || String(code ?? '');
  if (!canonical) return '';
  return displayNames(canonical, canonical);
}

export function englishLanguageName(code) {
  const canonical = canonicalizeLocale(code) || String(code ?? '');
  if (!canonical) return '';
  return displayNames('en', canonical);
}

/** Local path, relative to the translation root, where Crowdin writes a file. */
export function translationPathFor(fileEntry) {
  return String(fileEntry.translationPath ?? fileEntry.source ?? '').replace(/^\/+/, '');
}

/**
 * Directories that may contain a language's downloaded files. The exact
 * Crowdin locale is preferred, followed by the Crowdin id, the two-letter code,
 * and any existing directory from the same language family.
 */
export function translationDirectoriesFor(entry, availableDirectories = []) {
  const candidates = new Set();
  for (const value of [entry.crowdinLocale, entry.crowdinId, entry.twoLettersCode, entry.websiteLocale]) {
    if (value) candidates.add(canonicalizeLocale(value));
  }
  for (const directory of availableDirectories) {
    if (languageFamilyKey(directory) === languageFamilyKey(entry.websiteLocale ?? entry.crowdinId)) {
      candidates.add(canonicalizeLocale(directory));
    }
  }
  const exactLocale = canonicalizeLocale(entry.crowdinLocale);
  const exactId = canonicalizeLocale(entry.crowdinId);
  const rank = (value) => (value === exactLocale ? 0 : value === exactId ? 1 : 2);
  return [...candidates].filter(Boolean).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/**
 * Deduplicate language entries that resolve to the same family. The entry with
 * published translation files wins, then the one with the highest approval
 * progress, then a stable lexical id. The merged-away ids are preserved.
 */
/**
 * Shared string counting for Crowdin exports. A target string only counts as
 * translated when it is non-empty and differs from the source after whitespace
 * collapsing; arrays are matched by their common identity field when possible.
 */
function collapseText(value) {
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

export function countUsableStrings(source, target) {
  if (typeof source === 'string') {
    return typeof target === 'string' && target.trim() !== '' && collapseText(target) !== collapseText(source) ? 1 : 0;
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

export function dedupeLanguageEntries(entries) {
  const byFamily = new Map();
  for (const entry of entries) {
    const family = languageFamilyKey(entry.websiteLocale ?? entry.crowdinId);
    if (!family) continue;
    const candidate = { ...entry };
    const existing = byFamily.get(family);
    if (!existing) {
      byFamily.set(family, { ...candidate, mergedFrom: candidate.mergedFrom ?? [] });
      continue;
    }
    const score = (item) =>
      (item.translationReady ? 1000 : 0) +
      (item.enabled ? 100 : 0) +
      Number(item.approvalProgress ?? 0) +
      Number(item.filesPresent ?? 0) * 0.01;
    const winner = score(candidate) > score(existing) ? candidate : existing;
    const loser = winner === candidate ? existing : candidate;
    byFamily.set(family, {
      ...winner,
      mergedFrom: [...new Set([...(winner.mergedFrom ?? []), loser.crowdinId, ...(loser.mergedFrom ?? [])])]
        .filter((id) => id && id !== winner.crowdinId)
        .sort()
    });
  }
  return [...byFamily.values()].sort((a, b) => String(a.websiteLocale).localeCompare(String(b.websiteLocale)));
}
