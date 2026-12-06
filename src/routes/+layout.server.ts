import type { LayoutServerLoad } from './$types';
import { getMeta } from '#lib/server/data';

export const load: LayoutServerLoad = ({ locals }) => {
  return { locale: locals.locale, meta: getMeta() };
};
