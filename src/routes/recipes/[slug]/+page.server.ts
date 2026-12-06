import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { getRecipe } from '#lib/server/data';

export const load: PageServerLoad = ({ params }) => {
  const recipe = getRecipe(params.slug);
  if (!recipe) throw error(404, 'Recipe not found');
  return { recipe };
};
