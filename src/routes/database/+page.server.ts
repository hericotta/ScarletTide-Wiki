import type { PageServerLoad } from './$types';
import { getTablesIndex } from '#lib/server/data';

export const load: PageServerLoad = ({ url }) => {
  const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
  const sort = url.searchParams.get('sort') ?? 'name';
  const all = getTablesIndex();
  let filtered = all.filter((table) => {
    if (!q) return true;
    return [table.name, table.file, ...table.fieldNames].join(' ').toLowerCase().includes(q);
  });
  filtered = filtered.slice().sort((a, b) => {
    if (sort === 'records') return b.records - a.records || a.name.localeCompare(b.name);
    if (sort === 'fields') return b.fields - a.fields || a.name.localeCompare(b.name);
    if (sort === 'duplicates') return b.duplicateIds - a.duplicateIds || a.name.localeCompare(b.name);
    return a.name.localeCompare(b.name);
  });
  return {
    tables: filtered,
    filters: { q: url.searchParams.get('q') ?? '', sort },
    totalTables: all.length,
    totalRecords: all.reduce((sum, table) => sum + table.records, 0),
    totalFields: all.reduce((sum, table) => sum + table.fields, 0),
    emptyCount: all.filter((table) => table.empty).length,
    duplicateTables: all.filter((table) => table.duplicateIds > 0).length
  };
};
