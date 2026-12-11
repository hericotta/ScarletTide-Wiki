import type { PageServerLoad } from './$types';
import { getSkills } from '#lib/server/data';
import { paginate } from '#lib/pagination';
import { searchText } from '#lib/search-text';

function haystack(item: any): string {
  return searchText([item.id, item.dataName, item.type, item.name?.zh, item.name?.vi, item.name?.en, item.description?.zh, item.description?.vi]);
}

export const load: PageServerLoad = ({ url }) => {
  const q = (url.searchParams.get('q') ?? '').trim();
  const type = url.searchParams.get('type') ?? '';
  const ultimate = url.searchParams.get('ultimate') ?? '';
  const sort = url.searchParams.get('sort') ?? 'id';
  const all = getSkills();
  const types = [...new Set(all.map((item) => item.type).filter(Boolean))].sort() as string[];

  let filtered = all.filter((item) => {
    if (q && !haystack(item).includes(q.toLowerCase())) return false;
    if (type && item.type !== type) return false;
    if (ultimate === '1' && !item.isUltimate) return false;
    if (ultimate === '0' && item.isUltimate) return false;
    return true;
  });

  filtered = filtered.slice().sort((a, b) => {
    if (sort === 'name') return String(a.name?.zh ?? '').localeCompare(String(b.name?.zh ?? ''), 'zh-Hans');
    if (sort === 'cd') return (Number(a.cd) || 0) - (Number(b.cd) || 0) || a.id - b.id;
    return a.id - b.id;
  });

  return {
    ...paginate(filtered, url.searchParams.get('page'), 30),
    baseUrl: `${url.pathname}${url.search}`,
    filters: { q, type, ultimate, sort },
    facets: { types },
    totalAll: all.length
  };
};
