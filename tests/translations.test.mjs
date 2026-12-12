import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));

const localization = read('data/normalized/localization.json');
const meta = read('data/normalized/meta.json');
const items = read('data/normalized/items.json');
const zh = read('data/source/StringCn_zh-Hans.textmap.json');

const vi = localization.vi;
const sources = localization.viSources;
const stats = meta.localization.vi;

test('Crowdin remains the primary direct translation source', () => {
  assert.ok(stats.sourceCounts.crowdin >= 1164, `Crowdin direct keys: ${stats.sourceCounts.crowdin}`);
  assert.ok(stats.crowdinUsableKeys >= 1164, `Crowdin usable keys: ${stats.crowdinUsableKeys}`);
  assert.equal(stats.conflicts, 4);
  assert.equal(stats.sourceMismatches, 4);
});

test('secondary, exact-reuse, and legacy layers are additive, not overwriting Crowdin', () => {
  assert.ok(stats.sourceCounts.secondary > 0);
  // reuse-crowdin is 0 when the direct Crowdin export has no gaps; the additive
  // layers below must still reconcile exactly with the usable key count.
  assert.ok(stats.sourceCounts['legacy-dist-v30'] > 0);
  const layered = ['crowdin', 'secondary', 'reuse-crowdin', 'legacy-dist-v30', 'reuse-legacy']
    .reduce((sum, source) => sum + (stats.sourceCounts[source] ?? 0), 0);
  assert.equal(stats.usableKeys, layered);
  assert.equal(Object.keys(vi).length, stats.usableKeys);
  assert.equal(stats.missingKeys, Object.keys(zh).length - stats.usableKeys);
});

test('every translated key has a known provenance source', () => {
  const allowed = new Set(['crowdin', 'secondary', 'reuse-crowdin', 'reuse-secondary', 'legacy-dist-v30', 'reuse-legacy']);
  assert.equal(Object.keys(sources).length, Object.keys(vi).length);
  for (const [key, source] of Object.entries(sources)) {
    assert.ok(allowed.has(source), `unknown translation source ${source} for ${key}`);
    assert.ok(Object.hasOwn(vi, key), `source without translation for ${key}`);
    assert.ok(String(vi[key]).trim().length > 0, `empty translation for ${key}`);
  }
});

test('untranslated text is not replaced with a copy of Chinese', () => {
  for (const [key, target] of Object.entries(vi)) {
    assert.notEqual(target, zh[key], `untranslated Chinese was stored as VI for ${key}`);
  }
});

test('documented VI name corrections replace non-canonical hero names', () => {
  assert.equal(
    localization.corrections.total,
    Object.values(localization.corrections.byPair).reduce((sum, count) => sum + count, 0)
  );
  assert.equal(localization.corrections.total > 0, true);
  assert.deepEqual(Object.keys(localization.corrections.byPair).length, 2);
  assert.ok(localization.corrections.byPair['Yongzhou → Oday'] > 0);
  assert.ok(localization.corrections.byPair['Lưu Phong → Liufeng'] > 0);
  for (const value of Object.values(vi)) {
    assert.ok(!String(value).includes('Yongzhou'), 'Yongzhou remains in VI text');
    assert.ok(!String(value).includes('Lưu Phong'), 'Lưu Phong remains in VI text');
  }
  assert.equal(vi['Heroname.3007'], 'Oday');
  assert.equal(vi['Heroname.4004'], 'Liufeng');
});

test('item catalog uses direct secondary translations when available', () => {
  assert.equal(items.filter((item) => item.name?.vi).length, 382);
  assert.equal(items.filter((item) => item.description?.vi).length, 356);
  const sample = items.find((item) => item.id === '200001');
  assert.equal(sample.name.vi, 'Nguồn Đồng Cơ Bản');
  assert.equal(sample.name.viSource, 'secondary');
  assert.equal(sample.name.zh, '基础铜源');
  assert.equal(sample.name.en, 'Basic Copper Source');
});
