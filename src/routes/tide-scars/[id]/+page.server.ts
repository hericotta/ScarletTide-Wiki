import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { getTideScar } from '#lib/server/data';

export const load: PageServerLoad = ({ params }) => {
  const card = getTideScar(params.id);
  if (!card) throw error(404, 'Tide Scar not found');
  return { card };
};
