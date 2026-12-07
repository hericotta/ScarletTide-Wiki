import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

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

test('validates ID-array translations and reports duplicates and unknown IDs', () => {
  const result = validateValue(
    [
      { ID: 1, name: 'One' },
      { ID: 2, name: 'Two' }
    ],
    [
      { ID: 1, name: 'Một' },
      { ID: 1, name: 'Hai' },
      { ID: 99, name: 'Unknown' }
    ]
  );
  const found = codes(result);
  assert.ok(found.includes('ARRAY_DUPLICATE_ID'));
  assert.ok(found.includes('ARRAY_UNKNOWN_ID'));
  assert.equal(result.stats.missingRecords, 1);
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
