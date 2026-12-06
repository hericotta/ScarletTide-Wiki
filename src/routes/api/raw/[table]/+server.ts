import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getRawTable } from '#lib/server/data';

export const GET: RequestHandler = ({ params, request }) => {
  const table = getRawTable(params.table);
  if (!table) throw error(404, 'Table not found');
  const etag = `"${table.meta.sha256}"`;
  const cacheControl = 'public, max-age=86400, stale-while-revalidate=604800';
  if (request.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers: { etag, 'cache-control': cacheControl } });
  }
  return new Response(JSON.stringify(table.rows, null, 2) + '\n', {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `inline; filename="${table.meta.file.replace(/[^a-zA-Z0-9._-]/g, '_')}"`,
      'cache-control': cacheControl,
      etag
    }
  });
};
