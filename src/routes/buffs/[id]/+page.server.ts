import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { getBuff } from '#lib/server/data';

export const load: PageServerLoad = ({ params }) => {
  const buff = getBuff(params.id);
  if (!buff) throw error(404, 'Buff not found');
  return { buff };
};
