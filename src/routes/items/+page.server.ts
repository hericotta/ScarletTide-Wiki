import type { PageServerLoad } from './$types';
import { getItems, getSourceItems } from '#lib/server/data';
import { paginate } from '#lib/pagination';

function itemHaystack(item: any): string {
  return [item.id, item.type, item.name?.zh, item.name?.vi, item.description?.zh].filter(Boolean).join(' ').toLowerCase();
}
function sourceHaystack(item: any): string {
  return [item.sourceId, item.sourceTable, item.name, item.names?.zh, item.names?.vi, item.description?.zh, item.comment]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

export const load: PageServerLoad = ({ url }) => {
  const tab = url.searchParams.get('tab') === 'source' ? 'source' : 'itemdb';
  const q = (url.searchParams.get('q') ?? '').trim();
  const type = url.searchParams.get('type') ?? '';
  const table = url.searchParams.get('table') ?? '';
  const sort = url.searchParams.get('sort') ?? 'id';
  const items = getItems();
  const sourceItems = getSourceItems();

  if (tab === 'source') {
    let filtered = sourceItems.filter((item) => {
      if (q && !sourceHaystack(item).includes(q.toLowerCase())) return false;
      if (table && item.sourceTable !== table) return false;
      return true;
    });
    filtered = filtered.slice().sort((a, b) => {
      if (sort === 'name') return String(a.name).localeCompare(String(b.name), 'zh-Hans');
      if (sort === 'table') return a.sourceTable.localeCompare(b.sourceTable) || Number(a.sourceId) - Number(b.sourceId);
      return Number(a.sourceId) - Number(b.sourceId) || a.sourceTable.localeCompare(b.sourceTable);
    });
    return {
      tab,
      ...paginate(filtered, url.searchParams.get('page'), 40),
      baseUrl: `${url.pathname}${url.search}`,
      filters: { q, type, table, sort },
      facets: {
        types: [...new Set(items.map((item) => item.type).filter(Boolean))].sort() as string[],
        tables: [...new Set(sourceItems.map((item) => item.sourceTable))].sort() as string[]
      },
      totalAll: sourceItems.length,
      itemCount: items.length
    };
  }

  let filtered = items.filter((item) => {
    if (q && !itemHaystack(item).includes(q.toLowerCase())) return false;
    if (type && item.type !== type) return false;
    return true;
  });
  filtered = filtered.slice().sort((a, b) => {
    if (sort === 'name') return String(a.name?.zh ?? '').localeCompare(String(b.name?.zh ?? ''), 'zh-Hans');
    if (sort === 'type') return String(a.type).localeCompare(String(b.type)) || Number(a.id) - Number(b.id);
    return Number(a.id) - Number(b.id) || String(a.type).localeCompare(String(b.type));
  });

  return {
    tab,
    ...paginate(filtered, url.searchParams.get('page'), 40),
    baseUrl: `${url.pathname}${url.search}`,
    filters: { q, type, table, sort },
    facets: {
      types: [...new Set(items.map((item) => item.type).filter(Boolean))].sort() as string[],
      tables: [...new Set(sourceItems.map((item) => item.sourceTable))].sort() as string[]
    },
    totalAll: items.length,
    itemCount: items.length,
    sourceCount: sourceItems.length
  };
};
