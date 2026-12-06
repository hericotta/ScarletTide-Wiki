import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { getSkill } from '#lib/server/data';

export const load: PageServerLoad = ({ params }) => {
  const skill = getSkill(params.id);
  if (!skill) throw error(404, 'Skill not found');
  return { skill };
};
