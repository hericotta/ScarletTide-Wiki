const LOCALE_ID_RE = /^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})*$/;

export type EligibilityInput = {
  websiteLocale: string;
  enabled?: boolean;
  translationReady?: boolean;
  selectable?: boolean;
  usableStrings?: number;
  filesPresent?: number;
  filesExpected?: number;
};

export type Eligibility = {
  selectable: boolean;
  partial: boolean;
  coveragePercent: number | null;
  reason: string;
};

/**
 * Dynamic language eligibility. A locale is selectable only when it is enabled,
 * has a structurally valid locale id, has a catalog with at least one usable
 * non-empty translation, and has passed the registry's structural checks.
 * Coverage uses the Crowdin source phrase total as the single denominator.
 * The stored `selectable` flag is only a legacy fallback when usableStrings is
 * absent - the flag itself is never trusted over the evidence.
 */
export function evaluateLanguageEligibility(
  entry: EligibilityInput,
  sourcePhraseTotal: number | null
): Eligibility {
  const coveragePercent =
    typeof entry.usableStrings === 'number' && sourcePhraseTotal && sourcePhraseTotal > 0
      ? Math.round((entry.usableStrings / sourcePhraseTotal) * 1000) / 10
      : null;
  if (entry.enabled === false) return { selectable: false, partial: false, coveragePercent, reason: 'disabled' };
  if (!LOCALE_ID_RE.test(entry.websiteLocale)) return { selectable: false, partial: false, coveragePercent, reason: 'invalid-locale-id' };
  if (entry.filesExpected && entry.filesPresent === 0) return { selectable: false, partial: false, coveragePercent, reason: 'no-catalog' };
  const usable =
    typeof entry.usableStrings === 'number' ? entry.usableStrings > 0 : entry.translationReady === true || entry.selectable === true;
  if (!usable) return { selectable: false, partial: false, coveragePercent, reason: 'no-usable-translations' };
  const partial = coveragePercent === null ? false : coveragePercent < 100;
  return { selectable: true, partial, coveragePercent, reason: 'eligible' };
}
