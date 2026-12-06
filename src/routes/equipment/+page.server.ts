import type { PageServerLoad } from './$types';
import { getEquipment } from '#lib/server/data';
import { paginate } from '#lib/pagination';

function haystack(item: any): string {
  return [item.id, item.name?.zh, item.name?.vi, item.name?.en, item.icon, item.suit?.name?.zh]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

export const load: PageServerLoad = ({ url }) => {
  const q = (url.searchParams.get('q') ?? '').trim();
  const position = url.searchParams.get('position') ?? '';
  const rare = url.searchParams.get('rare') ?? '';
  const sort = url.searchParams.get('sort') ?? 'id';
  const all = getEquipment();
  const positions = [...new Set(all.map((item) => item.position).filter((value) => value !== null))].sort(
    (a, b) => Number(a) - Number(b)
  ) as number[];
  const rares = [...new Set(all.map((item) => item.rare).filter((value) => value !== null))].sort(
    (a, b) => Number(b) - Number(a)
  ) as number[];

  let filtered = all.filter((item) => {
    if (q && !haystack(item).includes(q.toLowerCase())) return false;
    if (position && String(item.position) !== position) return false;
    if (rare && String(item.rare) !== rare) return false;
    return true;
  });

  filtered = filtered.slice().sort((a, b) => {
    if (sort === 'name') return String(a.name?.zh ?? '').localeCompare(String(b.name?.zh ?? ''), 'zh-Hans');
    if (sort === 'rare') return (b.rare ?? 0) - (a.rare ?? 0) || a.id - b.id;
    return a.id - b.id;
  });

  return {
    ...paginate(filtered, url.searchParams.get('page'), 24),
    baseUrl: `${url.pathname}${url.search}`,
    filters: { q, position, rare, sort },
    facets: { positions, rares },
    totalAll: all.length
  };
};
