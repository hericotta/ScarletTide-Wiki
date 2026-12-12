import type { PageServerLoad } from './$types';
import { getCharacters } from '#lib/server/data';
import { paginate } from '#lib/pagination';
import { searchText } from '#lib/search-text';

function haystack(item: any): string {
  return searchText([
    item.id,
    item.dataName,
    item.name?.zh,
    item.name?.vi,
    item.name?.en,
    item.description?.zh,
    item.description?.vi
  ]);
}

export const load: PageServerLoad = ({ url }) => {
  const q = (url.searchParams.get('q') ?? '').trim();
  const rarity = url.searchParams.get('rarity') ?? '';
  const sort = url.searchParams.get('sort') ?? 'id';
  const all = getCharacters();
  const facetRarities = [...new Set(all.map((item) => item.rareLevel).filter((value) => value !== null))].sort(
    (a, b) => Number(b) - Number(a)
  ) as number[];

  let filtered = all.filter((item) => {
    if (q && !haystack(item).includes(q.toLowerCase())) return false;
    if (rarity && String(item.rareLevel) !== rarity) return false;
    return true;
  });

  filtered = filtered.slice().sort((a, b) => {
    if (sort === 'name') {
      return String(a.name?.zh ?? '').localeCompare(String(b.name?.zh ?? ''), 'zh-Hans');
    }
    if (sort === 'rarity') return (b.rareLevel ?? 0) - (a.rareLevel ?? 0) || a.id - b.id;
    return a.id - b.id;
  });

  const page = paginate(filtered, url.searchParams.get('page'), 24);
  return {
    ...page,
    items: page.items.map((item) => ({
      id: item.id,
      path: item.path,
      name: item.name,
      description: item.description,
      dataName: item.dataName,
      rareLevel: item.rareLevel,
      counts: item.counts
    })),
    baseUrl: `${url.pathname}${url.search}`,
    filters: { q, rarity, sort },
    facets: { rarities: facetRarities },
    totalAll: all.length
  };
};
