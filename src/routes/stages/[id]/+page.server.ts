import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { getStage } from '#lib/server/data';

export const load: PageServerLoad = ({ params }) => {
  const stage = getStage(params.id);
  if (!stage) throw error(404, 'Stage not found');
  return { stage };
};
