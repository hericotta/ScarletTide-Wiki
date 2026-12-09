import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  extractHtmlTags,
  extractPlaceholders,
  sha256,
  validateFilePair,
  validateValue
} from '../scripts/crowdin/validate-translations.mjs';

function codes(result) {
  return result.issues.map((item) => item.code);
}

test('extracts placeholders and HTML tags without guessing', () => {
  assert.deepEqual(extractPlaceholders('Hi {name}, {count, plural, other {x}} %s %1$d %TAG%'), [
    '%1$d',
    '%TAG%',
    '%s',
    '{name}',
    '{x}'
  ]);
  assert.deepEqual(extractHtmlTags('<b>Hello</b> <a href="x">link</a>'), ['a', 'b']);
});

test('accepts a partial translation and counts missing keys', () => {
  const result = validateValue(
    { a: 'Hello {name}', b: 'World' },
    { a: 'Xin chào {name}' }
  );
  assert.deepEqual(codes(result), []);
  assert.equal(result.stats.missingKeys, 1);
  assert.equal(result.stats.translatedStrings, 1);
});

test('rejects unknown keys, placeholder changes, empty strings, and secrets', () => {
  const result = validateValue(
    { known: 'Hello {name}', empty: 'Text', secret: 'Safe' },
    {
      known: 'Xin chào {other}',
      empty: '   ',
      secret: 'ghp_abcdefghijklmnopqrstuvwxyz0123456789',
      unknown: 'value'
    }
  );
  const found = codes(result);
  assert.ok(found.includes('PLACEHOLDER_MISMATCH'));
  assert.ok(found.includes('EMPTY_TRANSLATION'));
  assert.ok(found.includes('SECRET_LIKE_VALUE'));
  assert.ok(found.includes('UNKNOWN_KEY'));
});

test('validates ID-array translations and reports unknown IDs', () => {
  const result = validateValue(
    [
      { ID: 1, name: 'One' },
      { ID: 2, name: 'Two' }
    ],
    [
      { ID: 1, name: 'Một' },
      { ID: 99, name: 'Unknown' }
    ]
  );
  const found = codes(result);
  assert.ok(found.includes('ARRAY_UNKNOWN_ID'));
  assert.equal(result.stats.missingRecords, 1);
});

test('falls back to positional comparison when Crowdin drops array IDs', () => {
  const result = validateValue(
    [
      { ID: 1, name: 'One' },
      { ID: 2, name: 'Two' }
    ],
    [
      { ID: '', name: 'Một' },
      { ID: '', name: 'Hai' },
      { ID: '', name: 'Extra' }
    ]
  );
  const found = codes(result);
  assert.ok(found.includes('ARRAY_IDENTITY_UNAVAILABLE'));
  assert.ok(found.includes('ARRAY_LENGTH_MISMATCH'));
  assert.ok(!found.includes('ARRAY_DUPLICATE_ID'));
});

test('rejects unsafe HTML and unexpected tags', () => {
  const result = validateValue(
    { text: '<b>Safe</b>' },
    { text: '<b>Unsafe</b><script>alert(1)</script>' }
  );
  const found = codes(result);
  assert.ok(found.includes('UNSAFE_HTML'));
  assert.ok(found.includes('UNEXPECTED_HTML_TAG'));
});

test('validates a file pair without modifying the source', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zeroera-crowdin-'));
  const source = path.join(root, 'source.json');
  const translation = path.join(root, 'translation.json');
  fs.writeFileSync(source, JSON.stringify({ key: 'Hello {name}', other: 'Unchanged' }));
  fs.writeFileSync(translation, JSON.stringify({ key: 'Xin chào {name}' }));
  const before = sha256(fs.readFileSync(source));

  const result = validateFilePair({ sourcePath: source, translationPath: translation, crowdinPath: '/source.json' });
  assert.equal(result.issues.filter((item) => item.severity === 'error').length, 0);
  assert.equal(sha256(fs.readFileSync(source)), before);
  assert.equal(result.stats.missingKeys, 1);

  fs.writeFileSync(translation, '{ invalid json');
  assert.throws(() =>
    validateFilePair({ sourcePath: source, translationPath: translation, crowdinPath: '/source.json' })
  );
  fs.rmSync(root, { recursive: true, force: true });
});

test('validates English and Vietnamese independently and fails on either locale', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zeroera-crowdin-locales-'));
  fs.mkdirSync(path.join(root, 'data/crowdin/en'), { recursive: true });
  fs.mkdirSync(path.join(root, 'data/crowdin/vi'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'data/crowdin/file-map.json'),
    JSON.stringify({
      projectSlug: 'sca-tid-zeroera',
      sourceLanguage: 'zh-CN',
      targetLanguages: ['en', 'vi'],
      translationRoot: 'data/crowdin',
      files: [{ source: 'source.json', crowdinPath: '/source.json' }]
    })
  );
  fs.writeFileSync(path.join(root, 'source.json'), JSON.stringify({ hello: 'Hello {name}', other: 'Other' }));
  fs.writeFileSync(path.join(root, 'data/crowdin/en/source.json'), JSON.stringify({ hello: 'Hi {name}' }));
  fs.writeFileSync(path.join(root, 'data/crowdin/vi/source.json'), JSON.stringify({ hello: '   ' }));
  const sourceBefore = fs.readFileSync(path.join(root, 'source.json'));

  const script = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    'scripts/crowdin/validate-translations.mjs'
  );
  const result = spawnSync(process.execPath, [script, '--report', 'report.json'], {
    cwd: root,
    encoding: 'utf8'
  });
  assert.equal(result.status, 1, result.stdout + result.stderr);
  const report = JSON.parse(fs.readFileSync(path.join(root, 'report.json'), 'utf8'));
  assert.equal(report.valid, false);
  assert.equal(report.locales.en.errors, 0);
  assert.ok(report.locales.vi.errors > 0);
  assert.equal(report.locales.en.untranslated, 0);
  assert.equal(report.locales.vi.untranslated, 0);
  assert.deepEqual(fs.readFileSync(path.join(root, 'source.json')), sourceBefore);
  fs.rmSync(root, { recursive: true, force: true });
});
