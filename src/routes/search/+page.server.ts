import type { PageServerLoad } from './$types';
import { getSearchIndex, search } from '#lib/server/data';
import { paginate } from '#lib/pagination';

export const load: PageServerLoad = ({ url }) => {
  const q = (url.searchParams.get('q') ?? '').trim();
  const type = (url.searchParams.get('type') ?? '').trim();
  const index = getSearchIndex();
  const typeCounts = new Map<string, number>();
  for (const doc of index) typeCounts.set(doc.type, (typeCounts.get(doc.type) ?? 0) + 1);

  const results = q ? search(q, { type: type || undefined, limit: 300 }) : [];
  const page = paginate(results, url.searchParams.get('page'), 30);
  return {
    ...page,
    baseUrl: `${url.pathname}${url.search}`,
    filters: { q, type },
    totalIndex: index.length,
    types: [...typeCounts.entries()]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => a.value.localeCompare(b.value)),
    truncated: results.length >= 300
  };
};
