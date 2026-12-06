import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { getEnemy } from '#lib/server/data';

export const load: PageServerLoad = ({ params }) => {
  const enemy = getEnemy(params.id);
  if (!enemy) throw error(404, 'Enemy not found');
  return { enemy };
};
