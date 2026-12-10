import type { Locale } from './i18n';
import { display } from './format';
import { formatAttributeType } from './attribute-registry';

/** Distinct sorted rarity levels across equipment pieces (empty when no data). */
export function rarityLevels(pieces: Array<{ rare?: number | string | null }> | null | undefined): number[] {
  return [
    ...new Set(
      (pieces ?? [])
        .map((piece) => Number(piece?.rare))
        .filter((value) => Number.isFinite(value) && value > 0)
    )
  ].sort((a, b) => a - b);
}

export type SuitEffect = { required: number; items: Array<{ label: string; value: string }> };

/**
 * 2-piece / 4-piece effects of a suit, formatted through the attribute
 * registry. Unknown attribute ids keep the generic fallback (never guessed).
 */
export function suitEffects(suit: any, locale: Locale): SuitEffect[] {
  const effects: SuitEffect[] = [];
  for (const [required, list] of [
    [2, suit?.attr2],
    [4, suit?.attr4]
  ] as const) {
    if (!Array.isArray(list) || !list.length) continue;
    effects.push({
      required,
      items: list.map((attr: any) => {
        const formatted = formatAttributeType(attr.Type, attr.Val, locale);
        return { label: formatted.label, value: formatted.value };
      })
    });
  }
  return effects;
}

export function suitName(suit: any, locale: Locale, fallback: string): string {
  return display(suit?.name, locale).text ?? fallback;
}
