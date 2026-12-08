import path from 'node:path';
import { config } from '../../config/qa.config.mjs';
import { readJson, exists } from './fs-utils.mjs';

const cache = new Map();

export function loadData(name) {
  if (cache.has(name)) return cache.get(name);
  const file = path.join(config.repoRoot, 'data', 'normalized', `${name}.json`);
  if (!exists(file)) {
    cache.set(name, null);
    return null;
  }
  const value = readJson(file, null);
  cache.set(name, value);
  return value;
}

function firstWithPath(rows) {
  return (rows ?? []).find((row) => row && typeof row.path === 'string' && row.path.startsWith('/')) ?? null;
}

function first(rows) {
  return (rows ?? [])[0] ?? null;
}

let fixtureCache = null;

export function getFixtures() {
  if (fixtureCache) return fixtureCache;

  const characters = loadData('characters') ?? [];
  const equipment = loadData('equipment') ?? [];
  const items = loadData('items') ?? [];
  const enemies = loadData('enemies') ?? [];
  const skills = loadData('skills') ?? [];
  const buffs = loadData('buffs') ?? [];
  const drops = loadData('drops') ?? [];
  const recipes = loadData('recipes') ?? [];
  const story = loadData('story') ?? [];
  const tidemarks = loadData('tidemarks') ?? [];
  const sourceItems = loadData('source-items') ?? [];
  const stages = loadData('stages') ?? [];
  const tables = loadData('tables-index') ?? [];
  const meta = loadData('meta') ?? {};
  const searchIndex = loadData('search-index') ?? [];

  const character = firstWithPath(characters);
  const storyEntry = firstWithPath(story);
  const table = tables.find((entry) => entry.name && !entry.empty && entry.records > 0) ?? first(tables);
  const searchCharacter = searchIndex.find((entry) => entry.type === 'character' && entry.path) ?? null;
  const broadSearchQuery = 'a';

  fixtureCache = {
    available: Boolean(character && table),
    dataPresent: {
      characters: characters.length,
      equipment: equipment.length,
      items: items.length,
      enemies: enemies.length,
      skills: skills.length,
      buffs: buffs.length,
      drops: drops.length,
      recipes: recipes.length,
      story: story.length,
      tidemarks: tidemarks.length,
      sourceItems: sourceItems.length,
      stages: stages.length,
      tables: tables.length,
      searchIndex: searchIndex.length
    },
    meta,
    character,
    equipment: firstWithPath(equipment),
    item: firstWithPath(items),
    enemy: firstWithPath(enemies),
    skill: firstWithPath(skills),
    buff: firstWithPath(buffs),
    drop: firstWithPath(drops),
    recipe: firstWithPath(recipes),
    story: storyEntry,
    tidemark: firstWithPath(tidemarks),
    sourceItem: firstWithPath(sourceItems),
    stage: firstWithPath(stages),
    table,
    searchCharacter,
    broadSearchQuery,
    characterNameEn:
      character?.name?.en ?? character?.name?.vi ?? character?.name?.zh ?? String(character?.id ?? ''),
    characterId: character?.id ?? null,
    itemNameEn: items[0]?.name?.en ?? items[0]?.name?.vi ?? items[0]?.name?.zh ?? ''
  };

  return fixtureCache;
}

export function isDataReady() {
  const fixtures = getFixtures();
  return fixtures.available;
}

export function databaseFixtures() {
  const tables = loadData('tables-index') ?? [];
  return tables.filter((table) => table.name && table.records > 0).slice(0, 10);
}
