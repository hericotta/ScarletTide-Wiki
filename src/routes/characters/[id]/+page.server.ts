import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { getCharacter } from '#lib/server/data';

export const load: PageServerLoad = ({ params }) => {
  const character = getCharacter(params.id);
  if (!character) throw error(404, 'Character not found');
  return { character };
};
