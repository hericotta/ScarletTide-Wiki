import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { loadCrowdinTranslations } from '../scripts/localization/crowdin-translations.mjs';

function workspace() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zeroera-crowdin-load-'));
  fs.mkdirSync(path.join(root, 'data/source'), { recursive: true });
  fs.mkdirSync(path.join(root, 'data/crowdin/en/data/source'), { recursive: true });
  fs.mkdirSync(path.join(root, 'data/crowdin/vi/data/source'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'data/crowdin/file-map.json'),
    JSON.stringify({
      sourceLanguage: 'zh-CN',
      translationRoot: 'data/crowdin',
      files: [
        { source: 'data/source/strings.json', translationPath: 'data/source/strings.json', crowdinPath: '/strings.json' },
        { source: 'data/source/table.json', translationPath: 'data/source/table.json', crowdinPath: '/table.json' }
      ]
    })
  );
  fs.writeFileSync(
    path.join(root, 'data/source/strings.json'),
    JSON.stringify({ hello: 'Hello', same: 'Same', empty: 'Empty' })
  );
  fs.writeFileSync(
    path.join(root, 'data/source/table.json'),
    JSON.stringify([{ ID: 1, Name: 'Sword', Des: 'A blade' }])
  );
  fs.writeFileSync(
    path.join(root, 'data/crowdin/en/data/source/strings.json'),
    JSON.stringify({ hello: 'Hi', same: 'Same', empty: '' })
  );
  fs.writeFileSync(
    path.join(root, 'data/crowdin/en/data/source/table.json'),
    JSON.stringify([{ ID: 1, Name: 'Sword EN', Des: '' }])
  );
  fs.writeFileSync(path.join(root, 'data/crowdin/vi/data/source/strings.json'), '{ broken json');
  return root;
}

test('loads every language from the registry and keeps invalid files non-destructive', () => {
  const root = workspace();
  const fileMap = JSON.parse(fs.readFileSync(path.join(root, 'data/crowdin/file-map.json'), 'utf8'));
  const metadata = {
    project: {
      sourceLanguage: { crowdinId: 'zh-CN', websiteLocale: 'zh' },
      targetLanguages: [
        { crowdinId: 'en', websiteLocale: 'en', translationDirectories: ['en'] },
        { crowdinId: 'vi', websiteLocale: 'vi', translationDirectories: ['vi'] }
      ]
    }
  };
  const result = loadCrowdinTranslations({ root, fileMap, metadata, sourceTextMap: new Map() });
  const english = result.byWebsiteLocale.get('en');
  assert.equal(english.byKey.get('hello'), 'Hi');
  assert.equal(english.byKey.has('same'), false);
  assert.equal(english.byKey.has('empty'), false);
  assert.equal(english.byText.get('Hello'), 'Hi');
  assert.equal(english.byText.get('Sword'), 'Sword EN');
  assert.equal(english.stats.filesInvalid, 0);
  const vietnamese = result.byWebsiteLocale.get('vi');
  assert.equal(vietnamese.stats.filesInvalid, 1);
  assert.ok(result.warnings.some((warning) => warning.includes('could not be parsed')));
  fs.rmSync(root, { recursive: true, force: true });
});

test('never treats the source language as a translation target', () => {
  const root = workspace();
  const fileMap = JSON.parse(fs.readFileSync(path.join(root, 'data/crowdin/file-map.json'), 'utf8'));
  const metadata = {
    project: {
      sourceLanguage: { crowdinId: 'zh-CN', websiteLocale: 'zh' },
      targetLanguages: [
        { crowdinId: 'zh-CN', websiteLocale: 'zh', translationDirectories: ['zh-CN'] },
        { crowdinId: 'en', websiteLocale: 'en', translationDirectories: ['en'] }
      ]
    }
  };
  const result = loadCrowdinTranslations({ root, fileMap, metadata, sourceTextMap: new Map() });
  assert.deepEqual([...result.byWebsiteLocale.keys()], ['en']);
  assert.ok(result.warnings.some((warning) => warning.includes('source language')));
  fs.rmSync(root, { recursive: true, force: true });
});

test('source echoes with normalized punctuation are not stored as translations', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zeroera-crowdin-echo-'));
  fs.mkdirSync(path.join(root, 'data/source'), { recursive: true });
  fs.mkdirSync(path.join(root, 'data/crowdin/de/data/source'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'data/crowdin/file-map.json'),
    JSON.stringify({
      sourceLanguage: 'zh-CN',
      translationRoot: 'data/crowdin',
      files: [{ source: 'data/source/strings.json', translationPath: 'data/source/strings.json', crowdinPath: '/strings.json' }]
    })
  );
  fs.writeFileSync(
    path.join(root, 'data/source/strings.json'),
    JSON.stringify({ schedule: '6：30 起床', real: 'Hello' })
  );
  fs.writeFileSync(
    path.join(root, 'data/crowdin/de/data/source/strings.json'),
    // Crowdin exports an untranslated entry as the source with half-width punctuation.
    JSON.stringify({ schedule: '6:30 起床', real: 'Hallo' })
  );
  const fileMap = JSON.parse(fs.readFileSync(path.join(root, 'data/crowdin/file-map.json'), 'utf8'));
  const metadata = {
    project: {
      sourceLanguage: { crowdinId: 'zh-CN', websiteLocale: 'zh' },
      targetLanguages: [{ crowdinId: 'de', websiteLocale: 'de', translationDirectories: ['de'] }]
    }
  };
  const result = loadCrowdinTranslations({ root, fileMap, metadata, sourceTextMap: new Map() });
  const german = result.byWebsiteLocale.get('de');
  assert.equal(german.byKey.has('schedule'), false, 'punctuation-normalized source echo was stored as German');
  assert.equal(german.byKey.get('real'), 'Hallo');
  fs.rmSync(root, { recursive: true, force: true });
});
