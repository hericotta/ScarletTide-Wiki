#!/usr/bin/env node
/**
 * Remove Crowdin exports that contain zero usable translations.
 *
 * Crowdin exports a file for every enabled language, even when that language
 * has no approved translation. Keeping those files would bloat the repository
 * and could make an empty language look "present". This script only deletes a
 * file when the language registry says the whole language is not translation
 * ready and the file itself contains zero translated strings. A language with
 * any usable string is never touched. Missing or invalid files are left alone.
 *
 * Usage: node scripts/crowdin/prune-untranslated.mjs [--dry-run]
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
function argValue(name, fallback) {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}

const metadataPath = path.resolve(ROOT, argValue('--metadata', 'data/localization/languages.json'));
const registry = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
const translationsRoot = path.resolve(
  ROOT,
  argValue('--translations-root', registry.translationRoot ?? 'data/crowdin')
);

function isInsideRoot(file) {
  return file === translationsRoot || file.startsWith(`${translationsRoot}${path.sep}`);
}

function removeEmptyDirectories(directory) {
  if (!fs.existsSync(directory)) return;
  for (const child of fs.readdirSync(directory, { withFileTypes: true })) {
    if (child.isDirectory()) removeEmptyDirectories(path.join(directory, child.name));
  }
  if (directory !== translationsRoot && fs.readdirSync(directory).length === 0) {
    fs.rmdirSync(directory);
  }
}

const removed = [];
const kept = [];
const skipped = [];
for (const language of registry.project?.targetLanguages ?? []) {
  if (language.translationReady !== false) {
    kept.push(language.crowdinId);
    continue;
  }
  for (const file of language.translationFiles ?? []) {
    if (file.status !== 'present') continue;
    if ((file.usableStrings ?? 0) > 0) {
      skipped.push({ language: language.crowdinId, file: file.file, reason: 'has usable strings' });
      continue;
    }
    const absolute = path.resolve(ROOT, file.file);
    if (!isInsideRoot(absolute)) {
      skipped.push({ language: language.crowdinId, file: file.file, reason: 'outside translation root' });
      continue;
    }
    if (!fs.existsSync(absolute)) continue;
    if (!dryRun) fs.unlinkSync(absolute);
    removed.push({ language: language.crowdinId, file: file.file });
  }
  for (const directory of language.translationDirectories ?? []) {
    if (!dryRun) removeEmptyDirectories(path.join(translationsRoot, directory));
  }
}

console.log(
  JSON.stringify(
    {
      dryRun,
      removed: removed.length,
      keptLanguages: kept,
      skipped,
      files: removed
    },
    null,
    2
  )
);
