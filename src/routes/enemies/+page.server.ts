import type { PageServerLoad } from './$types';
import { getEnemies } from '#lib/server/data';
import { paginate } from '#lib/pagination';
import { searchText } from '#lib/search-text';

function haystack(item: any): string {
  return searchText([item.id, item.dataName, item.name?.zh, item.name?.vi, item.description?.zh, item.description?.vi, item.rating, item.career]);
}

export const load: PageServerLoad = ({ url }) => {
  const q = (url.searchParams.get('q') ?? '').trim();
  const rating = url.searchParams.get('rating') ?? '';
  const career = url.searchParams.get('career') ?? '';
  const sort = url.searchParams.get('sort') ?? 'id';
  const all = getEnemies();
  const ratings = [...new Set(all.map((item) => item.rating).filter((value) => value !== null))].sort((a, b) => Number(a) - Number(b)) as number[];
  const careers = [...new Set(all.map((item) => item.career).filter((value) => value !== null))].sort((a, b) => Number(a) - Number(b)) as number[];

  let filtered = all.filter((item) => {
    if (q && !haystack(item).includes(q.toLowerCase())) return false;
    if (rating && String(item.rating) !== rating) return false;
    if (career && String(item.career) !== career) return false;
    return true;
  });
  filtered = filtered.slice().sort((a, b) => {
    if (sort === 'name') return String(a.name?.zh ?? '').localeCompare(String(b.name?.zh ?? ''), 'zh-Hans');
    if (sort === 'rating') return (b.rating ?? 0) - (a.rating ?? 0) || a.id - b.id;
    return a.id - b.id;
  });

  const page = paginate(filtered, url.searchParams.get('page'), 30);
  return {
    ...page,
    items: page.items.map((item) => ({
      id: item.id,
      path: item.path,
      name: item.name,
      description: item.description,
      dataName: item.dataName,
      rating: item.rating,
      career: item.career,
      counts: item.counts
    })),
    baseUrl: `${url.pathname}${url.search}`,
    filters: { q, rating, career, sort },
    facets: { ratings, careers },
    totalAll: all.length
  };
};
