import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { getEquipmentItem } from '#lib/server/data';

export const load: PageServerLoad = ({ params }) => {
  const equipment = getEquipmentItem(params.id);
  if (!equipment) throw error(404, 'Equipment not found');
  return { equipment };
};
