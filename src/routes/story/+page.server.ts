import type { PageServerLoad } from './$types';
import { getStory } from '#lib/server/data';
import { paginate } from '#lib/pagination';
import { searchText } from '#lib/search-text';

function haystack(entry: any): string {
  return searchText([
    entry.id,
    entry.kind,
    entry.title,
    entry.titleValue?.vi,
    entry.titleValue?.en,
    entry.subtitle,
    entry.text,
    entry.textValue?.vi,
    entry.textValue?.en,
    entry.comment,
    entry.section,
    ...entry.lines.flatMap((line: any) => [line.label, line.text, line.textValue?.vi, line.textValue?.en]),
    ...entry.heroes.flatMap((hero: any) => [hero.id, hero.name?.zh, hero.name?.vi, hero.name?.en])
  ]);
}

export const load: PageServerLoad = ({ url }) => {
  const q = (url.searchParams.get('q') ?? '').trim();
  const kind = url.searchParams.get('kind') ?? '';
  const sort = url.searchParams.get('sort') ?? 'id';
  const all = getStory();
  const kinds = [...new Set(all.map((entry) => entry.kind))].sort();
  const kindCounts = new Map<string, number>();
  for (const entry of all) kindCounts.set(entry.kind, (kindCounts.get(entry.kind) ?? 0) + 1);

  let filtered = all.filter((entry) => {
    if (kind && entry.kind !== kind) return false;
    if (q && !haystack(entry).includes(q.toLowerCase())) return false;
    return true;
  });

  filtered = filtered.slice().sort((a, b) => {
    if (sort === 'title') return String(a.title ?? '').localeCompare(String(b.title ?? ''), 'zh-Hans');
    if (sort === 'kind') return a.kind.localeCompare(b.kind) || a.id - b.id;
    return a.id - b.id;
  });

  const page = paginate(filtered, url.searchParams.get('page'), 40);
  return {
    ...page,
    baseUrl: `${url.pathname}${url.search}`,
    filters: { q, kind, sort },
    totalAll: all.length,
    kinds: kinds.map((value) => ({ value, count: kindCounts.get(value) ?? 0 })),
    totalLines: all.reduce((sum, entry) => sum + entry.lines.length, 0)
  };
};
