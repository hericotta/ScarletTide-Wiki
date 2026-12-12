import type { PageServerLoad } from './$types';
import { getEquipment } from '#lib/server/data';
import { paginate } from '#lib/pagination';
import { searchText } from '#lib/search-text';

// Search covers individual equipment IDs/names/icons and the parent set
// (ID + every localized name), so a set can be found by its own identity.
function haystack(item: any): string {
  return searchText([
    item.id,
    item.name?.zh,
    item.name?.vi,
    item.name?.en,
    item.icon,
    item.suit?.id,
    item.suit?.name?.zh,
    item.suit?.name?.vi,
    item.suit?.name?.en
  ]);
}

export const load: PageServerLoad = ({ url }) => {
  const q = (url.searchParams.get('q') ?? '').trim();
  const position = url.searchParams.get('position') ?? '';
  const rare = url.searchParams.get('rare') ?? '';
  const sort = url.searchParams.get('sort') ?? 'id';
  const all = getEquipment();
  const positions = [...new Set(all.map((item) => item.position).filter((value) => value !== null))].sort(
    (a, b) => Number(a) - Number(b)
  ) as number[];
  const rares = [...new Set(all.map((item) => item.rare).filter((value) => value !== null))].sort(
    (a, b) => Number(b) - Number(a)
  ) as number[];

  const filtered = all.filter((item) => {
    if (q && !haystack(item).includes(q.toLowerCase())) return false;
    if (position && String(item.position) !== position) return false;
    if (rare && String(item.rare) !== rare) return false;
    return true;
  });

  // Group matching pieces by equipment set. Filtering stays piece-level (same
  // URL parameters and semantics), but the list is presented per set.
  const groups = new Map<number, { id: number; suit: any; pieces: any[] }>();
  for (const item of filtered) {
    const suitId = Number(item.suit?.id ?? 0);
    if (!groups.has(suitId)) groups.set(suitId, { id: suitId, suit: item.suit ?? null, pieces: [] });
    groups.get(suitId)!.pieces.push(item);
  }

  const pieceOrder = (a: any, b: any) => (a.position ?? 0) - (b.position ?? 0) || (b.rare ?? 0) - (a.rare ?? 0);
  let sets = [...groups.values()].map((group) => {
    const allPieces = all.filter((item) => Number(item.suit?.id ?? 0) === group.id);
    return {
      id: group.id,
      suit: group.suit,
      name: group.suit?.name ?? null,
      path: [...group.pieces].sort(pieceOrder)[0]?.path ?? '/equipment',
      pieces: [...group.pieces].sort(pieceOrder),
      allPieceCount: allPieces.length,
      // Deterministic representative: the smallest child equipment id.
      minPieceId: Math.min(...allPieces.map((item: any) => item.id)),
      rarityLevels: [
        ...new Set(allPieces.map((item: any) => item.rare).filter((value: any) => value !== null && value !== undefined))
      ].sort((a: any, b: any) => Number(a) - Number(b))
    };
  });

  // Deterministic set-level sort rules:
  //   id   -> smallest child equipment id (stable under filters)
  //   name -> source set name (zh collation), tie-break by set id
  //   rare -> highest available rarity desc, tie-break by set id
  sets = sets.sort((a, b) => {
    if (sort === 'name') return String(a.name?.zh ?? '').localeCompare(String(b.name?.zh ?? ''), 'zh-Hans') || a.id - b.id;
    if (sort === 'rare') {
      const max = (set: any) => Math.max(0, ...set.rarityLevels.map(Number));
      return max(b) - max(a) || a.id - b.id;
    }
    return a.minPieceId - b.minPieceId;
  });

  return {
    ...paginate(sets, url.searchParams.get('page'), 12),
    baseUrl: `${url.pathname}${url.search}`,
    filters: { q, position, rare, sort },
    facets: { positions, rares },
    totalAll: all.length,
    totalSets: sets.length,
    matchedPieces: filtered.length
  };
};
