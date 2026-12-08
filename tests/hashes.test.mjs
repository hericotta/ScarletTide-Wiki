import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd();

function readSums(dir) {
  return fs
    .readFileSync(path.join(ROOT, dir, 'SHA256SUMS'), 'utf8')
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => ({
      expected: line.slice(0, 64),
      relative: line.slice(64).trim().replace(/^\*/, '')
    }));
}

function hash(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

test('immutable primary inputs match recorded hashes', () => {
  const sums = readSums('data/source');
  assert.equal(sums.length, 5);
  for (const entry of sums) {
    const file = path.join(ROOT, entry.relative);
    assert.ok(fs.existsSync(file), `missing ${entry.relative}`);
    assert.equal(hash(file), entry.expected, `hash mismatch for ${entry.relative}`);
  }
});

test('secondary translation inputs match recorded hashes', () => {
  const sums = readSums('data/secondary');
  assert.ok(sums.length >= 2, 'expected the published secondary translation inputs');
  for (const entry of sums) {
    const file = path.join(ROOT, 'data', 'secondary', entry.relative);
    assert.ok(fs.existsSync(file), `missing ${entry.relative}`);
    assert.equal(hash(file), entry.expected, `hash mismatch for ${entry.relative}`);
  }
});
