import type { Locale } from './i18n';
import { formatAttributeField } from './attribute-registry';

/**
 * Ascension/break milestone logic shared by character and Tidemark detail views.
 *
 * The source tables expose only `BreakLevel` and `HeroLevelUpLimit` per break
 * row (no explicit unlock level). The mapping used here is the cap semantics:
 * a break row is active while the selected level is at or below its
 * `HeroLevelUpLimit`, and the last row stays active above the final limit.
 * It is derived from the data (no hardcoded milestones) and is monotonic, but
 * it is pending confirmation against in-game behaviour.
 *
 * Break rows are cumulative snapshots (values scale with BreakLevel), so only
 * the active row's non-zero AttrType* values are shown - never summed across
 * rows and never interpolated.
 */
export function activeBreak(breaks: any[] | null | undefined, level: number): any | null {
  if (!breaks?.length) return null;
  const sorted = [...breaks].sort(
    (a, b) => (Number(a.HeroLevelUpLimit) || 0) - (Number(b.HeroLevelUpLimit) || 0)
  );
  for (const row of sorted) {
    if ((Number(row.HeroLevelUpLimit) || 0) >= level) return row;
  }
  return sorted[sorted.length - 1];
}

const NON_STAT_FIELDS = new Set([
  'ID', 'HeroID', 'SubCardID', 'BreakLevel', 'HeroLevelUpLimit', 'Comment',
  'DeductList', 'StarDes', 'starDesValue', 'Dialog', 'dialog'
]);

export type BonusStat = { label: string; value: string };

/** Localized "+value" bonus stats of the active break row (empty when none). */
export function breakBonusStats(
  breaks: any[] | null | undefined,
  level: number,
  locale: Locale
): BonusStat[] {
  const row = activeBreak(breaks, level);
  if (!row) return [];
  const stats: BonusStat[] = [];
  for (const [field, raw] of Object.entries(row)) {
    if (NON_STAT_FIELDS.has(field) || typeof raw !== 'number' || raw === 0) continue;
    if (!/^AttrType/.test(field)) continue;
    const formatted = formatAttributeField(field, raw, locale);
    stats.push({ label: formatted.label, value: `+${formatted.value}` });
  }
  return stats;
}

/** True when the selected level sits exactly on a break milestone boundary. */
export function isBreakMilestone(breaks: any[] | null | undefined, level: number): boolean {
  return Boolean(breaks?.some((row) => Number(row.HeroLevelUpLimit) === level));
}
