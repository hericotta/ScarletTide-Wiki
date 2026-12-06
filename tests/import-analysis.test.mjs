import assert from 'node:assert/strict';
import test from 'node:test';
import { zipSync } from 'fflate';
import {
  IMPORT_LIMITS,
  ImportAnalysisError,
  analyzeJson,
  analyzeZip
} from '../src/lib/server/import-analysis.js';

const encoder = new TextEncoder();

function json(value) {
  return encoder.encode(JSON.stringify(value));
}

test('analyzeJson reports rows, field types, missing values, and duplicate IDs', () => {
  const result = analyzeJson([
    { ID: 1, Name: 'Alpha', Value: null },
    { ID: 1, Name: 'Beta' },
    { Name: 'Gamma', Value: 3 }
  ]);

  assert.equal(result.rootIsArray, true);
  assert.equal(result.rows, 3);
  assert.equal(result.objectRows, 3);
  assert.equal(result.idField, 'ID');
  assert.equal(result.duplicateIds, 1);
  assert.equal(result.missingIds, 1);
  assert.deepEqual(result.duplicateSamples, [{ id: '1', count: 2 }]);

  const name = result.fieldDetails.find((field) => field.name === 'Name');
  assert.equal(name.present, 3);
  assert.equal(name.missing, 0);
  assert.deepEqual(name.types, [{ type: 'string', count: 3 }]);

  const value = result.fieldDetails.find((field) => field.name === 'Value');
  assert.equal(value.present, 2);
  assert.equal(value.missing, 1);
  assert.equal(value.nulls, 1);
});

test('analyzeJson handles an object root without inventing an array', () => {
  const result = analyzeJson({ ID: 'hero-1', Name: 'Test' }, 42);
  assert.equal(result.rootIsArray, false);
  assert.equal(result.rootType, 'object');
  assert.equal(result.rows, 1);
  assert.equal(result.bytes, 42);
  assert.equal(result.idField, 'ID');
});

test('analyzeZip inspects safe JSON entries and rejects traversal paths', () => {
  const archive = zipSync({
    'Hero.json': json([
      { ID: 1, Name: 'Alpha' },
      { ID: 1, Name: 'Beta' }
    ]),
    'nested/Skill.json': json({ ID: 10, Name: 'Skill' }),
    '../evil.json': json({ ID: 99 }),
    'notes.txt': encoder.encode('not json')
  });

  const result = analyzeZip(archive);
  assert.equal(result.jsonEntries, 2);
  assert.equal(result.inspected, 2);
  assert.equal(result.files.length, 2);
  assert.deepEqual(result.unsafePaths, ['../evil.json']);
  assert.equal(result.errors.length, 0);

  const hero = result.files.find((file) => file.name === 'Hero.json');
  assert.equal(hero.analysis.duplicateIds, 1);
  assert.equal(hero.analysis.rows, 2);

  const skill = result.files.find((file) => file.name === 'nested/Skill.json');
  assert.equal(skill.analysis.rootIsArray, false);
  assert.equal(skill.analysis.idField, 'ID');

  const notes = result.entryList.find((entry) => entry.name === 'notes.txt');
  assert.equal(notes.status, 'skipped');
  const evil = result.entryList.find((entry) => entry.name === '../evil.json');
  assert.equal(evil.status, 'unsafe');
});

test('analyzeZip rejects absolute, Windows-separator, and traversal paths', () => {
  const archive = zipSync({
    '/absolute.json': json({ ID: 1 }),
    'windows\\path.json': json({ ID: 2 }),
    'safe.json': json({ ID: 3 })
  });
  const result = analyzeZip(archive);
  assert.equal(result.jsonEntries, 1);
  assert.deepEqual(result.unsafePaths.sort(), ['/absolute.json', 'windows\\path.json']);
  assert.deepEqual(result.files.map((file) => file.name), ['safe.json']);
});

test('analyzeZip reports invalid JSON entries without failing the archive', () => {
  const archive = zipSync({
    'broken.json': encoder.encode('{ nope'),
    'valid.json': json([{ ID: 1 }])
  });
  const result = analyzeZip(archive);
  assert.equal(result.jsonEntries, 2);
  assert.equal(result.inspected, 1);
  assert.equal(result.errors.length, 1);
  assert.equal(result.errors[0].code, 'invalid-json');
});

test('analyzeZip enforces the compressed-size limit', () => {
  const tooLarge = new Uint8Array(IMPORT_LIMITS.zipBytes + 1);
  assert.throws(
    () => analyzeZip(tooLarge),
    (error) => error instanceof ImportAnalysisError && error.code === 'zip-too-large'
  );
});

test('analyzeZip rejects non-ZIP bytes', () => {
  assert.throws(
    () => analyzeZip(encoder.encode('this is not a zip')),
    (error) => error instanceof ImportAnalysisError && error.code === 'zip-invalid'
  );
});
