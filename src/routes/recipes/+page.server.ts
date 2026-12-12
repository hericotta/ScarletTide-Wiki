import type { PageServerLoad } from './$types';
import { getRecipes } from '#lib/server/data';
import { paginate } from '#lib/pagination';
import { searchText } from '#lib/search-text';

function haystack(recipe: any): string {
  return searchText([
    recipe.id,
    recipe.kind,
    recipe.comment,
    recipe.name?.zh,
    recipe.name?.vi,
    recipe.name?.en,
    recipe.description?.zh,
    recipe.description?.vi,
    recipe.icon,
    recipe.itemId,
    recipe.category,
    recipe.mode
  ]);
}

export const load: PageServerLoad = ({ url }) => {
  const q = (url.searchParams.get('q') ?? '').trim();
  const tab = url.searchParams.get('tab') === 'compose' ? 'compose' : 'recipe';
  const sort = url.searchParams.get('sort') ?? 'id';
  const rare = url.searchParams.get('rare') ?? '';
  const all = getRecipes();
  const tabItems = all.filter((recipe) => recipe.kind === tab);
  const rareLevels = [
    ...new Set(tabItems.map((recipe) => recipe.rareLevel).filter((value) => value !== null && value !== undefined))
  ].sort((a, b) => Number(b) - Number(a)) as number[];

  let filtered = tabItems.filter((recipe) => {
    if (q && !haystack(recipe).includes(q.toLowerCase())) return false;
    if (rare && String(recipe.rareLevel) !== rare) return false;
    return true;
  });

  filtered = filtered.slice().sort((a, b) => {
    if (sort === 'name') {
      return String(a.name?.zh ?? a.comment ?? '').localeCompare(String(b.name?.zh ?? b.comment ?? ''), 'zh-Hans');
    }
    if (sort === 'rare') return (b.rareLevel ?? 0) - (a.rareLevel ?? 0) || a.id - b.id;
    if (sort === 'rewards') return b.rewards.length - a.rewards.length || a.id - b.id;
    return a.id - b.id;
  });

  const page = paginate(filtered, url.searchParams.get('page'), 30);
  return {
    ...page,
    baseUrl: `${url.pathname}${url.search}`,
    filters: { q, sort, tab, rare },
    totalAll: all.length,
    totalRecipes: all.filter((recipe) => recipe.kind === 'recipe').length,
    totalCompose: all.filter((recipe) => recipe.kind === 'compose').length,
    facets: { rareLevels }
  };
};
