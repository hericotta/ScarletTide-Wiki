import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data', 'normalized');

const errors = [];
const warnings = [];

function error(message) {
  errors.push(message);
}

function warn(message) {
  warnings.push(message);
}

function readJson(name) {
  const file = path.join(DATA_DIR, name);
  if (!fs.existsSync(file)) {
    error(`Missing normalized file: data/normalized/${name}`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (exception) {
    error(`Invalid JSON in data/normalized/${name}: ${exception.message}`);
    return null;
  }
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function assert(condition, message) {
  if (!condition) error(message);
}

function expectCount(label, actual, expected) {
  assert(actual === expected, `${label}: expected ${expected}, found ${actual}`);
}

function uniqueValues(rows, selector, label) {
  const seen = new Set();
  const duplicates = [];
  for (const row of rows) {
    const value = selector(row);
    if (value === null || value === undefined) continue;
    const key = String(value);
    if (seen.has(key)) duplicates.push(key);
    seen.add(key);
  }
  assert(duplicates.length === 0, `${label}: duplicate values (${duplicates.slice(0, 10).join(', ')})`);
  return seen;
}

function requireFields(rows, label, fields) {
  for (const [index, row] of rows.entries()) {
    if (!row || typeof row !== 'object') {
      error(`${label}[${index}] is not an object`);
      continue;
    }
    for (const field of fields) {
      if (row[field] === undefined || row[field] === null || row[field] === '') {
        error(`${label}[${index}] is missing required field "${field}"`);
      }
    }
  }
}

function verifyChecksums(dir, role) {
  const sumFile = path.join(dir, 'SHA256SUMS');
  if (!fs.existsSync(sumFile)) {
    error(`Missing checksum file: ${path.relative(ROOT, sumFile)}`);
    return 0;
  }
  const base = role === 'primary' ? ROOT : dir;
  let verified = 0;
  for (const line of fs.readFileSync(sumFile, 'utf8').trim().split(/\r?\n/).filter(Boolean)) {
    const expected = line.slice(0, 64);
    const relative = line.slice(64).trim().replace(/^\*/, '');
    const file = path.resolve(base, relative);
    if (!file.startsWith(base + path.sep)) {
      error(`${role} checksum path escapes its base directory: ${relative}`);
      continue;
    }
    if (!fs.existsSync(file)) {
      error(`Missing ${role} file: ${path.relative(ROOT, file)}`);
      continue;
    }
    const actual = sha256(file);
    assert(actual === expected, `${role} hash mismatch: ${path.relative(ROOT, file)}`);
    verified += 1;
  }
  return verified;
}

const meta = readJson('meta.json');
const tables = readJson('tables-index.json');
const characters = readJson('characters.json');
const tidemarks = readJson('tidemarks.json');
const skills = readJson('skills.json');
const equipment = readJson('equipment.json');
const items = readJson('items.json');
const sourceItems = readJson('source-items.json');
const enemies = readJson('enemies.json');
const buffs = readJson('buffs.json');
const drops = readJson('drops.json');
const recipes = readJson('recipes.json');
const stages = readJson('stages.json');
const story = readJson('story.json');
const searchIndex = readJson('search-index.json');
const localization = readJson('localization.json');

if (errors.length) {
  for (const message of errors) console.error(`ERROR ${message}`);
  process.exit(1);
}

for (const [name, value] of [
  ['tables-index.json', tables],
  ['characters.json', characters],
  ['tidemarks.json', tidemarks],
  ['skills.json', skills],
  ['equipment.json', equipment],
  ['items.json', items],
  ['source-items.json', sourceItems],
  ['enemies.json', enemies],
  ['buffs.json', buffs],
  ['drops.json', drops],
  ['recipes.json', recipes],
  ['stages.json', stages],
  ['story.json', story],
  ['search-index.json', searchIndex]
]) {
  assert(Array.isArray(value), `${name} root must be an array`);
}

if (!meta || !localization) {
  for (const message of errors) console.error(`ERROR ${message}`);
  process.exit(1);
}

console.log('Verifying source and secondary-source hashes...');
const primaryVerified = verifyChecksums(path.join(ROOT, 'data', 'source'), 'primary');
const secondaryVerified = verifyChecksums(path.join(ROOT, 'data', 'secondary'), 'secondary');
assert(primaryVerified === 5, `Expected 5 primary source files, verified ${primaryVerified}`);
assert(secondaryVerified === 3, `Expected 3 secondary translation files, verified ${secondaryVerified}`);
assert(
  meta.sourceVerification.length === primaryVerified + secondaryVerified,
  `meta.sourceVerification has ${meta.sourceVerification.length} entries; expected ${primaryVerified + secondaryVerified}`
);

console.log('Validating source table inventory...');
expectCount('tables', tables.length, 156);
expectCount('source records', tables.reduce((sum, table) => sum + table.records, 0), 14286);
uniqueValues(tables, (table) => table.name, 'tables');
assert(tables.filter((table) => table.empty).length === 5, `Expected 5 empty source tables, found ${tables.filter((table) => table.empty).length}`);
assert(tables.every((table) => table.duplicateIds === 0), 'One or more source tables contain duplicate IDs');

console.log('Validating normalized entity identities...');
expectCount('characters', characters.length, 22);
expectCount('tidemarks', tidemarks.length, 20);
expectCount('skills', skills.length, 278);
expectCount('equipment', equipment.length, 54);
expectCount('items', items.length, 382);
expectCount('source items', sourceItems.length, 296);
expectCount('enemies', enemies.length, 59);
expectCount('buffs', buffs.length, 8);
expectCount('drops', drops.length, 168);
expectCount('recipes', recipes.length, 72);
expectCount('stages', stages.length, 108);
expectCount('story', story.length, 1214);
expectCount('search documents', searchIndex.length, meta.counts.searchDocs);

assert(meta.counts.characters === characters.length, 'meta character count mismatch');
assert(meta.counts.tidemarks === tidemarks.length, 'meta Tidemark count mismatch');
assert(meta.counts.skills === skills.length, 'meta skill count mismatch');
assert(meta.counts.equipment === equipment.length, 'meta equipment count mismatch');
assert(meta.counts.items === items.length, 'meta item count mismatch');
assert(meta.counts.sourceItems === sourceItems.length, 'meta source item count mismatch');
assert(meta.counts.enemies === enemies.length, 'meta enemy count mismatch');
assert(meta.counts.buffs === buffs.length, 'meta buff count mismatch');
assert(meta.counts.drops === drops.length, 'meta drop count mismatch');
assert(meta.counts.recipes === recipes.length, 'meta recipe count mismatch');
assert(meta.counts.stages === stages.length, 'meta stage count mismatch');
assert(meta.counts.story === story.length, 'meta story count mismatch');
assert(meta.counts.searchDocs === searchIndex.length, 'meta search count mismatch');

uniqueValues(characters, (row) => row.id, 'character IDs');
uniqueValues(tidemarks, (row) => row.id, 'Tidemark IDs');
uniqueValues(skills, (row) => row.id, 'skill IDs');
uniqueValues(equipment, (row) => row.id, 'equipment IDs');
uniqueValues(items, (row) => `${row.id}|${row.type}`, 'item composite IDs');
uniqueValues(sourceItems, (row) => `${row.sourceTable}|${row.sourceId}`, 'source item composite IDs');
uniqueValues(sourceItems, (row) => row.slug, 'source item slugs');
uniqueValues(enemies, (row) => row.id, 'enemy IDs');
uniqueValues(buffs, (row) => row.id, 'buff IDs');
uniqueValues(drops, (row) => row.id, 'drop IDs');
uniqueValues(recipes, (row) => `${row.kind}|${row.id}`, 'recipe composite IDs');
uniqueValues(recipes, (row) => row.slug, 'recipe slugs');
uniqueValues(stages, (row) => row.id, 'stage IDs');
uniqueValues(story, (row) => `${row.kind}|${row.id}`, 'story composite IDs');
uniqueValues(story, (row) => row.slug, 'story slugs');
uniqueValues(searchIndex, (row) => row.key, 'search document keys');

requireFields(characters, 'characters', ['id', 'path', 'name', 'provenance']);
requireFields(tidemarks, 'tidemarks', ['id', 'path', 'name', 'levels', 'breaks', 'talents', 'provenance']);
requireFields(skills, 'skills', ['id', 'path', 'name', 'provenance']);
requireFields(equipment, 'equipment', ['id', 'path', 'name', 'provenance']);
requireFields(items, 'items', ['id', 'slug', 'path', 'name', 'description', 'provenance']);
requireFields(sourceItems, 'source items', ['sourceTable', 'sourceId', 'slug', 'path', 'names', 'provenance']);
requireFields(enemies, 'enemies', ['id', 'path', 'name', 'provenance']);
requireFields(buffs, 'buffs', ['id', 'path', 'name', 'provenance']);
requireFields(drops, 'drops', ['id', 'path', 'provenance']);
requireFields(recipes, 'recipes', ['id', 'slug', 'path', 'name', 'provenance']);
requireFields(stages, 'stages', ['id', 'path', 'name', 'provenance']);
requireFields(story, 'story', ['id', 'slug', 'path', 'title', 'titleValue', 'provenance']);
requireFields(searchIndex, 'search documents', ['key', 'type', 'path', 'title']);

for (const [label, rows] of [
  ['characters', characters],
  ['tidemarks', tidemarks],
  ['skills', skills],
  ['equipment', equipment],
  ['items', items],
  ['source items', sourceItems],
  ['enemies', enemies],
  ['buffs', buffs],
  ['drops', drops],
  ['recipes', recipes],
  ['stages', stages],
  ['story', story]
]) {
  for (const [index, row] of rows.entries()) {
    const provenance = row.provenance;
    if (!provenance || typeof provenance !== 'object') {
      error(`${label}[${index}] has no provenance object`);
      continue;
    }
    if (!provenance.sourceFile) error(`${label}[${index}] provenance is missing sourceFile`);
    if (row.id !== undefined && provenance.originalId === undefined) error(`${label}[${index}] provenance is missing originalId`);
    if (provenance.sourceTable) {
      const table = tables.find((entry) => entry.name === provenance.sourceTable);
      if (!table) error(`${label}[${index}] provenance references unknown table ${provenance.sourceTable}`);
    }
  }
}

console.log('Validating internal links...');
const tableNames = new Set(tables.map((table) => table.name));
const routeSets = [
  ['/characters/', new Set(characters.map((row) => String(row.id)))],
  ['/tide-scars/', new Set(tidemarks.map((row) => String(row.id)))],
  ['/skills/', new Set(skills.map((row) => String(row.id)))],
  ['/equipment/', new Set(equipment.map((row) => String(row.id)))],
  ['/items/', new Set(items.map((row) => String(row.slug)))],
  ['/source-items/', new Set(sourceItems.map((row) => String(row.slug)))],
  ['/enemies/', new Set(enemies.map((row) => String(row.id)))],
  ['/buffs/', new Set(buffs.map((row) => String(row.id)))],
  ['/drops/', new Set(drops.map((row) => String(row.id)))],
  ['/recipes/', new Set(recipes.map((row) => String(row.slug)))],
  ['/stages/', new Set(stages.map((row) => String(row.id)))],
  ['/story/', new Set(story.map((row) => String(row.slug)))]
];

function checkPath(link, context) {
  if (typeof link !== 'string' || !link.startsWith('/')) return;
  if (link.startsWith('/database/')) {
    const table = decodeURIComponent(link.slice('/database/'.length).split(/[/?#]/)[0]);
    if (!tableNames.has(table)) error(`${context}: unknown database table link ${link}`);
    return;
  }
  for (const [prefix, ids] of routeSets) {
    if (!link.startsWith(prefix)) continue;
    const id = decodeURIComponent(link.slice(prefix.length).split(/[/?#]/)[0]);
    if (!ids.has(id)) error(`${context}: unresolved internal link ${link}`);
    return;
  }
  if (link === '/' || link === '/search' || link === '/characters' || link === '/tide-scars' || link === '/skills' || link === '/equipment' || link === '/items' || link === '/enemies' || link === '/buffs' || link === '/drops' || link === '/recipes' || link === '/story' || link === '/database' || link === '/admin') return;
  error(`${context}: path does not match a known route: ${link}`);
}

function walkLinks(value, context, seen = new Set()) {
  if (!value || typeof value !== 'object') return;
  if (seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const entry of value) walkLinks(entry, context, seen);
    return;
  }
  for (const [key, entry] of Object.entries(value)) {
    if (key === 'href' || key === 'path') checkPath(entry, context);
    else walkLinks(entry, context, seen);
  }
}

for (const [label, rows] of [
  ['characters', characters],
  ['tidemarks', tidemarks],
  ['skills', skills],
  ['equipment', equipment],
  ['items', items],
  ['source items', sourceItems],
  ['enemies', enemies],
  ['buffs', buffs],
  ['drops', drops],
  ['recipes', recipes],
  ['stages', stages],
  ['story', story],
  ['search documents', searchIndex]
]) {
  for (const row of rows) walkLinks(row, label);
}

console.log('Validating localization provenance...');
const vi = localization.vi ?? {};
const viSources = localization.viSources ?? {};
const stats = localization.stats?.vi ?? meta.localization?.vi ?? {};
const viEntries = Object.entries(vi);
assert(viEntries.length === stats.usableKeys, `localization.vi has ${viEntries.length} entries; stats say ${stats.usableKeys}`);
assert(Object.keys(viSources).length === viEntries.length, 'localization.viSources count does not match localization.vi');
const sourceCounts = {};
for (const [key, source] of Object.entries(viSources)) {
  if (!Object.prototype.hasOwnProperty.call(vi, key)) error(`localization.viSources references untranslated key ${key}`);
  sourceCounts[source] = (sourceCounts[source] ?? 0) + 1;
}
for (const [source, count] of Object.entries(sourceCounts)) {
  assert(stats.sourceCounts?.[source] === count, `localization source count mismatch for ${source}: ${stats.sourceCounts?.[source]} vs ${count}`);
}
assert((stats.sourceCounts?.crowdin ?? 0) >= 1164, `Expected at least 1164 direct Crowdin keys, found ${stats.sourceCounts?.crowdin}`);
assert((stats.sourceCounts?.secondary ?? 0) > 0, 'Expected secondary-source translations');
// Exact-text reuse is additive: it fills gaps the direct Crowdin export leaves.
// A complete export legitimately makes it 0, so presence is not asserted here;
// the per-source counts are already checked against the stats above.
for (const [key, target] of viEntries) {
  if (!String(target).trim()) error(`Empty VI translation for key ${key}`);
  if (String(target).includes('Yongzhou') || String(target).includes('Lưu Phong')) {
    error(`Uncorrected VI hero name in ${key}`);
  }
}
assert((localization.corrections?.total ?? 0) > 0, 'Expected documented VI name corrections');
assert(items.filter((row) => row.name?.vi).length === 382, 'Not all item-DB names have a Vietnamese source');
assert(items.filter((row) => row.description?.vi).length === 356, 'Unexpected item-DB VI description coverage');

const untranslatedStories = story.filter((row) => !row.titleValue?.vi && !row.textValue?.vi && !row.lines.some((line) => line.textValue?.vi)).length;
if (untranslatedStories) warn(`${untranslatedStories} story records have no Vietnamese text in any supplied source; Chinese is shown.`);
const unresolvedMonsterRefs = stages.reduce((sum, stage) => sum + (stage.counts?.unresolvedMonsters ?? 0), 0);
if (unresolvedMonsterRefs) warn(`${unresolvedMonsterRefs} Stage.MonsterPreview references are unresolved.`);
if (meta.verifiedAssets === 0) warn('No verified media/entity mapping exists; media remains placeholder-only.');

for (const message of warnings) console.warn(`WARN  ${message}`);
if (errors.length) {
  for (const message of errors) console.error(`ERROR ${message}`);
  console.error(`\nValidation failed with ${errors.length} error(s).`);
  process.exit(1);
}

console.log('\nValidation passed.');
console.log(`Source files verified: ${primaryVerified} primary + ${secondaryVerified} secondary`);
console.log(`Normalized records: ${characters.length} characters, ${tidemarks.length} Tidemarks, ${skills.length} skills, ${equipment.length} equipment, ${items.length} item-DB, ${sourceItems.length} source items`);
console.log(`Content records: ${enemies.length} enemies, ${buffs.length} buffs, ${drops.length} drops, ${recipes.length} recipes, ${stages.length} stages, ${story.length} story`);
console.log(`Vietnamese keys: ${viEntries.length} (Crowdin ${sourceCounts.crowdin ?? 0}, secondary ${sourceCounts.secondary ?? 0}, reused ${sourceCounts['reuse-crowdin'] ?? 0})`);
console.log(`Warnings: ${warnings.length}`);
