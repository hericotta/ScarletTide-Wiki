import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const DATA = path.join(process.cwd(), 'data', 'normalized');
const read = (name) => JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));

const meta = read('meta.json');
const tables = read('tables-index.json');
const characters = read('characters.json');
const tidemarks = read('tidemarks.json');
const skills = read('skills.json');
const equipment = read('equipment.json');
const items = read('items.json');
const sourceItems = read('source-items.json');
const enemies = read('enemies.json');
const buffs = read('buffs.json');
const drops = read('drops.json');
const recipes = read('recipes.json');
const stages = read('stages.json');
const story = read('story.json');
const search = read('search-index.json');

test('source inventory is complete and valid', () => {
  assert.equal(tables.length, 156);
  assert.equal(tables.reduce((sum, table) => sum + table.records, 0), 14286);
  assert.equal(new Set(tables.map((table) => table.name)).size, tables.length);
  assert.equal(tables.filter((table) => table.empty).length, 5);
  assert.equal(tables.reduce((sum, table) => sum + table.duplicateIds, 0), 0);
});

test('module counts match metadata', () => {
  assert.equal(characters.length, 22);
  assert.equal(tidemarks.length, 20);
  assert.equal(skills.length, 278);
  assert.equal(equipment.length, 54);
  assert.equal(items.length, 382);
  assert.equal(sourceItems.length, 296);
  assert.equal(enemies.length, 59);
  assert.equal(buffs.length, 8);
  assert.equal(drops.length, 168);
  assert.equal(recipes.length, 72);
  assert.equal(stages.length, 108);
  assert.equal(story.length, 1214);
  assert.equal(search.length, meta.counts.searchDocs);
  assert.equal(meta.counts.tableRecords, 14286);
  assert.equal(meta.counts.tidemarks, tidemarks.length);
  assert.equal(meta.counts.stages, stages.length);
});

test('splash assets are resolved through the local registry with placeholder fallback data', () => {
  const registry = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', 'assets', 'splash-registry.json'), 'utf8'));
  assert.equal(meta.counts.splashFiles, registry.assets.length);
  const slot = (base, scope, mode) =>
    registry.assets.find((entry) => entry.base === base && entry.scope === scope && entry.mode === mode)?.path ?? null;
  const axe = characters.find((row) => row.id === 5006);
  assert.equal(axe.assets.animatedSrc, slot('AXE', 'character', 'dynamic'));
  assert.equal(axe.assets.subAnimatedSrc, slot('AXE', 'tidemark', 'dynamic'));
  const serval = characters.find((row) => row.id === 4001);
  assert.equal(serval.assets.animatedSrc, slot('Serval', 'character', 'dynamic'));
  assert.equal(serval.assets.staticSrc, slot('Serval', 'character', 'static'));
  const rydon = characters.find((row) => row.id === 3001);
  assert.equal(rydon.assets.animatedSrc, null);
  assert.equal(rydon.assets.staticSrc, null);
  const andoniTide = tidemarks.find((row) => row.id === 300301);
  assert.equal(andoniTide.assets.subStaticSrc, slot('Andoni', 'tidemark', 'static'));
  assert.equal(andoniTide.assets.subAnimatedSrc, null);
  const odayTide = tidemarks.find((row) => row.id === 400301);
  assert.equal(odayTide.assets.subAnimatedSrc, slot('Oday', 'tidemark', 'dynamic'));
  assert.equal(odayTide.assets.subStaticSrc, slot('Oday', 'tidemark', 'static'));
});

test('entity identities are unique', () => {
  assert.equal(new Set(items.map((row) => `${row.id}|${row.type}`)).size, items.length);
  assert.equal(new Set(sourceItems.map((row) => `${row.sourceTable}|${row.sourceId}`)).size, sourceItems.length);
  assert.equal(new Set(recipes.map((row) => `${row.kind}|${row.id}`)).size, recipes.length);
  assert.equal(new Set(story.map((row) => `${row.kind}|${row.id}`)).size, story.length);
  assert.equal(new Set(search.map((row) => row.key)).size, search.length);
});

test('records preserve provenance', () => {
  for (const [label, rows] of [
    ['characters', characters],
    ['skills', skills],
    ['equipment', equipment],
    ['items', items],
    ['sourceItems', sourceItems],
    ['enemies', enemies],
    ['buffs', buffs],
    ['drops', drops],
    ['recipes', recipes],
    ['stages', stages],
    ['story', story]
  ]) {
    for (const row of rows) {
      assert.ok(row.provenance?.sourceFile, `${label} ${row.id} has no sourceFile`);
      assert.notEqual(row.provenance?.originalId, undefined, `${label} ${row.id} has no originalId`);
    }
  }
});

test('stages expose unresolved monster notes instead of guessing', () => {
  for (const stage of stages) {
    assert.ok(Array.isArray(stage.monsters));
    const unresolved = stage.monsters.filter((monster) => !monster.resolved);
    assert.equal(stage.counts.unresolvedMonsters, unresolved.length);
    if (unresolved.length) {
      assert.ok(stage.notes.some((note) => note.includes('MonsterPreview')));
    }
  }
});
