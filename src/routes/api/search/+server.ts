import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { search } from '#lib/server/data';

const TYPE_ORDER = [
  'character',
  'equipment',
  'enemy',
  'skill',
  'item',
  'source-item',
  'tidemark',
  'recipe',
  'story',
  'buff',
  'drop'
];
const PER_TYPE = 5;
const MAX_ITEMS = 40;

type SearchGroup = {
  type: string;
  total: number;
  items: Array<{
    type: string;
    title: string;
    titleVi: string;
    titleEn: string;
    subtitle: string;
    text: string;
    path: string;
  }>;
};

export const GET: RequestHandler = ({ url }) => {
  const q = (url.searchParams.get('q') ?? '').replace(/\s+/g, ' ').trim().slice(0, 100);
  const type = (url.searchParams.get('type') ?? '').trim();
  if (!q) {
    return json({ query: '', groups: [], total: 0, truncated: false });
  }

  try {
    const matches = search(q, { type: type || undefined, limit: 300 }).filter(
      (doc) => typeof doc.path === 'string' && doc.path.startsWith('/') && !doc.path.startsWith('/admin')
    );
    const byType = new Map<string, SearchGroup>();
    for (const doc of matches) {
      const key = String(doc.type || 'unknown');
      const group = byType.get(key) ?? { type: key, total: 0, items: [] };
      group.total += 1;
      if (group.items.length < PER_TYPE) {
        group.items.push({
          type: key,
          title: String(doc.title ?? ''),
          titleVi: String(doc.titleVi ?? ''),
          titleEn: String(doc.titleEn ?? ''),
          subtitle: String(doc.subtitle ?? ''),
          text: String(doc.text ?? '').slice(0, 180),
          path: doc.path
        });
      }
      byType.set(key, group);
    }

    const groups = [...byType.values()]
      .sort((a, b) => {
        const ai = TYPE_ORDER.indexOf(a.type);
        const bi = TYPE_ORDER.indexOf(b.type);
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi) || a.type.localeCompare(b.type);
      })
      .slice(0, TYPE_ORDER.length);
    let remaining = MAX_ITEMS;
    for (const group of groups) {
      group.items = group.items.slice(0, remaining);
      remaining -= group.items.length;
      if (remaining <= 0) break;
    }
    const total = groups.reduce((sum, group) => sum + group.total, 0);
    return json({ query: q, groups, total, truncated: matches.length >= 300 });
  } catch {
    return json({ error: 'search-unavailable' }, { status: 503 });
  }
};
