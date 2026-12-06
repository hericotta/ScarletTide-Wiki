import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { getDrop } from '#lib/server/data';

export const load: PageServerLoad = ({ params }) => {
  const drop = getDrop(params.id);
  if (!drop) throw error(404, 'Drop not found');
  return { drop };
};
