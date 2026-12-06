import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(process.cwd(), 'data', 'normalized');
const TABLE_DIR = path.join(process.cwd(), 'data', 'source', 'game-tables', 'ScarletTide-ZeroEra-GameTables');
const TEXTMAP_FILE = path.join(process.cwd(), 'data', 'source', 'StringCn_zh-Hans.textmap.json');

const cache = new Map<string, unknown>();

function readJson<T>(file: string): T {
  if (!cache.has(file)) {
    let text: string;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
        throw new Error(`Missing data file: ${file}. Run "npm run data:build" first.`);
      }
      throw error;
    }
    cache.set(file, JSON.parse(text));
  }
  return cache.get(file) as T;
}

function normalized<T>(name: string): T {
  return readJson<T>(path.join(DATA_DIR, name));
}

export function getMeta(): any {
  return normalized('meta.json');
}

export function getTablesIndex(): any[] {
  return normalized('tables-index.json');
}

export function getCharacters(): any[] {
  return normalized('characters.json');
}

export function getTideScars(): any[] {
  return normalized('tide-scars.json');
}

export function getTideScar(id: string | number): any | null {
  return getTideScars().find((item) => String(item.id) === String(id)) ?? null;
}

export function getCharacter(id: string | number): any | null {
  return getCharacters().find((item) => String(item.id) === String(id)) ?? null;
}

export function getSkills(): any[] {
  return normalized('skills.json');
}

export function getSkill(id: string | number): any | null {
  return getSkills().find((item) => String(item.id) === String(id)) ?? null;
}

export function getEquipment(): any[] {
  return normalized('equipment.json');
}

export function getEquipmentItem(id: string | number): any | null {
  return getEquipment().find((item) => String(item.id) === String(id)) ?? null;
}

export function getItems(): any[] {
  return normalized('items.json');
}

export function getItem(slug: string): any | null {
  return getItems().find((item) => item.slug === slug) ?? null;
}

export function getSourceItems(): any[] {
  return normalized('source-items.json');
}

export function getSourceItem(slug: string): any | null {
  return getSourceItems().find((item) => item.slug === slug) ?? null;
}

export function getEnemies(): any[] {
  return normalized('enemies.json');
}

export function getEnemy(id: string | number): any | null {
  return getEnemies().find((item) => String(item.id) === String(id)) ?? null;
}

export function getBuffs(): any[] {
  return normalized('buffs.json');
}

export function getBuff(id: string | number): any | null {
  return getBuffs().find((item) => String(item.id) === String(id)) ?? null;
}

export function getDrops(): any[] {
  return normalized('drops.json');
}

export function getDrop(id: string | number): any | null {
  return getDrops().find((item) => String(item.id) === String(id)) ?? null;
}

export function getRecipes(): any[] {
  return normalized('recipes.json');
}

export function getRecipe(slug: string): any | null {
  return getRecipes().find((item) => item.slug === slug) ?? null;
}

export function getStages(): any[] {
  return normalized('stages.json');
}

export function getStage(id: string | number): any | null {
  return getStages().find((item) => String(item.id) === String(id)) ?? null;
}

export function getStory(): any[] {
  return normalized('story.json');
}

export function getStoryEntry(slug: string): any | null {
  return getStory().find((item) => item.slug === slug) ?? null;
}

export function getSearchIndex(): any[] {
  return normalized('search-index.json');
}

export function getLocalization(): any {
  return normalized('localization.json');
}

export function getTextMap(): Record<string, string> {
  return readJson<Record<string, string>>(TEXTMAP_FILE);
}

export function getTableMeta(name: string): any | null {
  return getTablesIndex().find((table) => table.name === name) ?? null;
}

export function getRawTable(name: string): { meta: any; rows: any[] } | null {
  const meta = getTableMeta(name);
  if (!meta || typeof meta.file !== 'string') return null;
  const tableDir = path.resolve(TABLE_DIR);
  const file = path.resolve(tableDir, meta.file);
  const relative = path.relative(tableDir, file);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return { meta, rows: readJson<any[]>(file) };
}

export type SearchOptions = {
  type?: string;
  limit?: number;
};

type SearchableDoc = {
  doc: any;
  title: string;
  titleVi: string;
  titleEn: string;
  subtitle: string;
  text: string;
};

let searchableIndex: SearchableDoc[] | null = null;

function getSearchableIndex(): SearchableDoc[] {
  if (!searchableIndex) {
    searchableIndex = getSearchIndex().map((doc) => ({
      doc,
      title: String(doc.title || '').toLowerCase(),
      titleVi: String(doc.titleVi || '').toLowerCase(),
      titleEn: String(doc.titleEn || '').toLowerCase(),
      subtitle: String(doc.subtitle || '').toLowerCase(),
      text: String(doc.text || '').toLowerCase()
    }));
  }
  return searchableIndex;
}

export function search(query: string, options: SearchOptions = {}): any[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const tokens = q.split(/\s+/).filter(Boolean);
  const type = options.type?.trim();
  const limit = Math.min(Math.max(Number(options.limit) || 80, 1), 300);

  const results: Array<{ doc: any; score: number }> = [];
  for (const entry of getSearchableIndex()) {
    const { doc, title, titleVi, titleEn, subtitle, text } = entry;
    if (type && doc.type !== type) continue;
    let score = 0;
    let matchedAll = true;
    for (const token of tokens) {
      const inTitle = title.includes(token);
      const inVi = titleVi.includes(token);
      const inEn = titleEn.includes(token);
      const inSubtitle = subtitle.includes(token);
      const inText = text.includes(token);
      if (!inTitle && !inVi && !inEn && !inSubtitle && !inText) {
        matchedAll = false;
        break;
      }
      if (inTitle) score += 14;
      if (inVi) score += 12;
      if (inEn) score += 12;
      if (inSubtitle) score += 5;
      if (inText) score += 1;
      if (title === token || titleVi === token || titleEn === token) score += 30;
    }
    if (!matchedAll) continue;
    results.push({ doc, score });
  }

  return results
    .sort((a, b) => b.score - a.score || String(a.doc.title).localeCompare(String(b.doc.title), 'zh-Hans'))
    .slice(0, limit)
    .map((entry) => entry.doc);
}

export function getDataStatus() {
  const meta = getMeta();
  const tables = getTablesIndex();
  return {
    meta,
    tables,
    emptyTables: tables.filter((table) => table.empty),
    largestTables: [...tables].sort((a, b) => b.records - a.records).slice(0, 10)
  };
}
