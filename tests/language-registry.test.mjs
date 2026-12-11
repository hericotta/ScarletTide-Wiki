import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  canonicalizeLocale,
  countUsableStrings,
  dedupeLanguageEntries,
  languageFamilyKey,
  nativeLanguageName,
  websiteLocaleFor
} from '../scripts/localization/language-registry.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SYNC_SCRIPT = path.join(HERE, '..', 'scripts/crowdin/sync-languages.mjs');

function runSync(cwd, args) {
  return spawnSync(process.execPath, [SYNC_SCRIPT, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, CROWDIN_PERSONAL_TOKEN: '' }
  });
}

function makeWorkspace(fixture) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zeroera-languages-'));
  fs.mkdirSync(path.join(root, 'data/crowdin/en/data/source'), { recursive: true });
  fs.mkdirSync(path.join(root, 'data/crowdin/vi/data/source'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'data/crowdin/file-map.json'),
    JSON.stringify({
      projectSlug: 'sca-tid-zeroera',
      projectId: 950551,
      sourceLanguage: 'zh-CN',
      translationRoot: 'data/crowdin',
      files: [{ source: 'source.json', translationPath: 'data/source/source.json', crowdinPath: '/source.json' }]
    })
  );
  fs.writeFileSync(path.join(root, 'source.json'), JSON.stringify({ hello: 'Hello' }));
  fs.writeFileSync(path.join(root, 'data/crowdin/en/data/source/source.json'), JSON.stringify({ hello: 'Hi' }));
  fs.writeFileSync(path.join(root, 'data/crowdin/vi/data/source/source.json'), JSON.stringify({ hello: 'Xin chào' }));
  fs.writeFileSync(path.join(root, 'fixture.json'), JSON.stringify(fixture));
  return root;
}

test('normalizes locale spelling without merging distinct scripts', () => {
  assert.equal(canonicalizeLocale('vi_vn'), 'vi-VN');
  assert.equal(canonicalizeLocale('ZH-cn'), 'zh-CN');
  assert.equal(languageFamilyKey('zh-CN'), languageFamilyKey('zh-Hans'));
  assert.notEqual(languageFamilyKey('zh-CN'), languageFamilyKey('zh-TW'));
  assert.equal(websiteLocaleFor('en-US', 'zh-CN'), 'en');
  assert.equal(websiteLocaleFor('vi-VN', 'zh-CN'), 'vi');
  assert.equal(websiteLocaleFor('zh-Hans', 'zh-CN'), 'zh');
  assert.equal(websiteLocaleFor('zh-TW', 'zh-CN'), 'zh-TW');
  assert.equal(websiteLocaleFor('pt-BR', 'zh-CN'), 'pt-BR');
  // Same Crowdin lang id, different locale spelling: stays one canonical entry.
  assert.equal(languageFamilyKey('pt-PT'), languageFamilyKey('pt-pt'));
  assert.equal(canonicalizeLocale('pt-pt'), 'pt-PT');
  assert.equal(websiteLocaleFor('pt-PT', 'zh-CN'), 'pt-PT');
  // en-GB and en-US share the en base, so both map to the same website locale.
  assert.equal(languageFamilyKey('en-GB'), languageFamilyKey('en-US'));
  assert.equal(websiteLocaleFor('en-GB', 'zh-CN'), 'en');
});

test('keeps Crowdin language ids while collapsing duplicate locales', () => {
  const deduped = dedupeLanguageEntries([
    { crowdinId: 'pt-PT', websiteLocale: 'pt-PT', translationReady: false, enabled: true },
    { crowdinId: 'pt-pt', websiteLocale: 'pt-PT', translationReady: true, enabled: true },
    { crowdinId: 'en', websiteLocale: 'en', translationReady: true, enabled: true },
    { crowdinId: 'en-GB', websiteLocale: 'en', translationReady: false, enabled: true }
  ]);
  const byCrowdin = new Map(deduped.map((entry) => [entry.crowdinId, entry]));
  assert.equal(deduped.length, 2);
  assert.deepEqual(byCrowdin.get('pt-pt')?.mergedFrom, ['pt-PT']);
  assert.deepEqual(byCrowdin.get('en')?.mergedFrom, ['en-GB']);
  // No id is invented or dropped silently: winners keep mergedFrom.
  const allIds = deduped.flatMap((entry) => [entry.crowdinId, ...(entry.mergedFrom ?? [])]).sort();
  assert.deepEqual(allIds, ['en', 'en-GB', 'pt-PT', 'pt-pt']);
});

test('native language names come from Intl, not a hardcoded list', () => {
  assert.equal(nativeLanguageName('vi'), 'Tiếng Việt');
  assert.match(nativeLanguageName('zh-CN'), /中文/);
  assert.equal(nativeLanguageName('en'), 'English');
});

test('deduplicates regional spellings and keeps the merged ids', () => {
  const deduped = dedupeLanguageEntries([
    { crowdinId: 'en-US', websiteLocale: 'en', translationReady: false, enabled: true },
    { crowdinId: 'en-GB', websiteLocale: 'en', translationReady: true, enabled: true }
  ]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].crowdinId, 'en-GB');
  assert.deepEqual(deduped[0].mergedFrom, ['en-US']);
});

test('counts configured languages from the fixture and only marks downloaded ones ready', () => {
  const fixture = {
    project: {
      id: 950551,
      identifier: 'sca-tid-zeroera',
      sourceLanguageId: 'zh-CN',
      targetLanguageIds: ['en', 'vi', 'ja', 'zh-CN']
    },
    languages: [
      { id: 'zh-CN', twoLettersCode: 'zh' },
      { id: 'en', twoLettersCode: 'en' },
      { id: 'vi', twoLettersCode: 'vi' },
      { id: 'ja', twoLettersCode: 'ja' }
    ],
    progress: []
  };
  const root = makeWorkspace(fixture);
  fs.mkdirSync(path.join(root, 'data/crowdin/ja/data/source'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'data/crowdin/ja/data/source/source.json'),
    JSON.stringify({ hello: 'Hello' })
  );
  const result = runSync(root, ['--fixture', 'fixture.json', '--write', '--now', '2026-12-09T00:00:00.000Z']);
  assert.equal(result.status, 0, result.stderr);
  const registry = JSON.parse(fs.readFileSync(path.join(root, 'data/localization/languages.json'), 'utf8'));
  assert.equal(registry.project.counts.configuredTargetLanguages, 3);
  assert.equal(registry.project.counts.translationReadyLanguages, 2);
  assert.equal(registry.project.counts.selectableTargetLanguages, 2);
  assert.equal(registry.project.sourceLanguageExcludedFromTargets, 1);
  const japanese = registry.project.targetLanguages.find((entry) => entry.crowdinId === 'ja');
  assert.equal(japanese.filesPresent, 1);
  assert.equal(japanese.usableStrings, 0);
  assert.equal(japanese.translationReady, false);
  assert.equal(japanese.selectable, false);
  assert.ok(!registry.project.targetLanguages.some((entry) => entry.crowdinId === 'zh-CN'));
  fs.rmSync(root, { recursive: true, force: true });
});

test('does not rewrite the registry when nothing language-relevant changed', () => {
  const fixture = {
    project: {
      id: 950551,
      identifier: 'sca-tid-zeroera',
      sourceLanguageId: 'zh-CN',
      targetLanguageIds: ['en', 'vi']
    },
    languages: [
      { id: 'zh-CN', twoLettersCode: 'zh' },
      { id: 'en', twoLettersCode: 'en' },
      { id: 'vi', twoLettersCode: 'vi' }
    ],
    progress: []
  };
  const root = makeWorkspace(fixture);
  const first = runSync(root, ['--fixture', 'fixture.json', '--write', '--now', '2026-12-09T00:00:00.000Z']);
  assert.equal(first.status, 0, first.stderr);
  const metadataPath = path.join(root, 'data/localization/languages.json');
  const before = fs.readFileSync(metadataPath, 'utf8');
  const second = runSync(root, ['--fixture', 'fixture.json', '--write', '--now', '2026-12-09T01:00:00.000Z']);
  assert.equal(second.status, 0, second.stderr);
  assert.equal(fs.readFileSync(metadataPath, 'utf8'), before);
  fs.rmSync(root, { recursive: true, force: true });
});

test('keeps the last valid registry when the API is unavailable', () => {
  const root = makeWorkspace({});
  const metadataPath = path.join(root, 'data/localization/languages.json');
  fs.mkdirSync(path.dirname(metadataPath), { recursive: true });
  const previous = '{\n  "schemaVersion": 1,\n  "sentinel": "keep-me"\n}\n';
  fs.writeFileSync(metadataPath, previous);
  const result = runSync(root, ['--write', '--keep-on-failure']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.readFileSync(metadataPath, 'utf8'), previous);
  const failure = runSync(root, ['--write']);
  assert.equal(failure.status, 1);
  assert.equal(fs.readFileSync(metadataPath, 'utf8'), previous);
  fs.rmSync(root, { recursive: true, force: true });
});

test('countUsableStrings counts only non-empty targets that differ from the source', () => {
  assert.equal(countUsableStrings('衣服', 'Trang phục'), 1);
  assert.equal(countUsableStrings('衣服', ''), 0);
  assert.equal(countUsableStrings('衣服', '   '), 0);
  assert.equal(countUsableStrings('衣服', '衣服'), 0);
  assert.equal(countUsableStrings('a  b', ' a b '), 0);
  assert.equal(
    countUsableStrings({ ID: 1, Name: '甲', Desc: '乙' }, { ID: 1, Name: 'Alpha', Desc: '' }),
    1
  );
  assert.equal(countUsableStrings([{ ID: 1, Name: '甲' }], [{ ID: 1, Name: 'Alpha' }]), 1);
  assert.equal(countUsableStrings([{ ID: 1, Name: '甲' }], [{ ID: 2, Name: 'Alpha' }]), 0);
});
