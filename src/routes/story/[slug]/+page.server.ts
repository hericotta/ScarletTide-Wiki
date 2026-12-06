import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { getStoryEntry } from '#lib/server/data';

export const load: PageServerLoad = ({ params }) => {
  const entry = getStoryEntry(params.slug);
  if (!entry) throw error(404, 'Story entry not found');
  return { entry };
};
