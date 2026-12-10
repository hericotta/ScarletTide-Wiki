import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';
import { getEquipment, getEquipmentItem } from '#lib/server/data';

export const load: PageServerLoad = ({ params }) => {
  const equipment = getEquipmentItem(params.id);
  if (!equipment) throw error(404, 'Equipment not found');
  const suitId = equipment.suit?.id ?? null;
  // All pieces of the same set, grouped for the Parts selector. Data is
  // read-only; no relationship is invented when a piece has no suit.
  const setPieces = suitId === null
    ? [equipment]
    : getEquipment()
        .filter((item: any) => item.suit?.id === suitId)
        .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0) || (b.rare ?? 0) - (a.rare ?? 0));
  return { equipment, setPieces };
};
