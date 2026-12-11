import type { PageServerLoad } from './$types';
import { getTidemarks } from '#lib/server/data';
import { paginate } from '#lib/pagination';
import { searchText } from '#lib/search-text';

function haystack(card: any): string {
  return searchText([
    card.id,
    card.dataName,
    card.name?.zh,
    card.name?.vi,
    card.name?.en,
    card.description?.zh,
    card.description?.vi,
    card.story?.zh,
    card.story?.vi,
    card.hero?.id,
    card.hero?.name?.zh,
    card.hero?.name?.vi,
    card.hero?.name?.en
  ]);
}

export const load: PageServerLoad = ({ url }) => {
  const q = (url.searchParams.get('q') ?? '').trim();
  const rare = url.searchParams.get('rare') ?? '';
  const hero = url.searchParams.get('hero') ?? '';
  const sort = url.searchParams.get('sort') ?? 'id';
  const all = getTidemarks();

  const rares = [...new Set(all.map((card) => card.rareLevel).filter((value) => value !== null))].sort((a, b) => Number(a) - Number(b));
  const heroMap = new Map();
  for (const card of all) {
    if (card.hero) heroMap.set(String(card.hero.id), card.hero);
  }
  const heroes = [...heroMap.values()].sort((a, b) => a.id - b.id);

  let filtered = all.filter((card) => {
    if (q && !haystack(card).includes(q.toLowerCase())) return false;
    if (rare && String(card.rareLevel) !== rare) return false;
    if (hero && String(card.hero?.id ?? '') !== hero) return false;
    return true;
  });

  filtered = filtered.slice().sort((a, b) => {
    if (sort === 'name') return String(a.name?.zh ?? '').localeCompare(String(b.name?.zh ?? ''), 'zh-Hans');
    if (sort === 'rare') return Number(b.rareLevel ?? 0) - Number(a.rareLevel ?? 0) || a.id - b.id;
    if (sort === 'hero') return Number(a.hero?.id ?? 0) - Number(b.hero?.id ?? 0) || a.id - b.id;
    return a.id - b.id;
  });

  const page = paginate(filtered, url.searchParams.get('page'), 24);
  return {
    ...page,
    items: page.items.map((card) => ({
      id: card.id,
      path: card.path,
      name: card.name,
      dataName: card.dataName,
      rareLevel: card.rareLevel,
      hero: card.hero,
      counts: card.counts
    })),
    baseUrl: `${url.pathname}${url.search}`,
    filters: { q, rare, hero, sort },
    facets: { rares, heroes },
    totalAll: all.length
  };
};
