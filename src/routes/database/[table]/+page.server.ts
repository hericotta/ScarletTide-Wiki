import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { getRawTable } from '#lib/server/data';
import { paginate } from '#lib/pagination';

const rowHaystacks = new WeakMap<object[], string[]>();

function haystacksFor(rows: object[]): string[] {
  let cached = rowHaystacks.get(rows);
  if (!cached) {
    cached = rows.map((row) => JSON.stringify(row).toLowerCase());
    rowHaystacks.set(rows, cached);
  }
  return cached;
}

export const load: PageServerLoad = ({ params, url }) => {
  const table = getRawTable(params.table);
  if (!table) throw error(404, 'Table not found');
  const q = (url.searchParams.get('q') ?? '').trim();
  const needle = q.toLowerCase();
  const fields = table.meta.fieldNames.length ? table.meta.fieldNames : Object.keys(table.rows[0] ?? {});
  const haystacks = q ? haystacksFor(table.rows) : null;
  const rows = table.rows
    .map((row: any, index: number) => ({ row, index }))
    .filter(({ index }: any) => !haystacks || haystacks[index].includes(needle));
  const page = paginate(rows, url.searchParams.get('page'), 50);
  return {
    ...page,
    baseUrl: `${url.pathname}${url.search}`,
    table: table.meta,
    fields,
    filters: { q },
    totalRows: table.rows.length,
    matchedRows: rows.length
  };
};
