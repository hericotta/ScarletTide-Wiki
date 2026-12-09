import type { LayoutServerLoad } from './$types';
import { getMeta } from '#lib/server/data';
import { languageOptions } from '#lib/languages';

export const load: LayoutServerLoad = ({ locals }) => {
  return { locale: locals.locale, meta: getMeta(), languages: languageOptions() };
};
