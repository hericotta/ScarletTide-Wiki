import registry from '../../data/localization/languages.json';
import { evaluateLanguageEligibility } from './language-availability';
export { evaluateLanguageEligibility } from './language-availability';
export type { Eligibility, EligibilityInput } from './language-availability';

export type LanguageKind = 'source' | 'target';

export type LanguageOption = {
  code: string;
  crowdinId: string;
  crowdinLocale: string | null;
  label: string;
  englishName: string;
  short: string;
  htmlLang: string;
  kind: LanguageKind;
  enabled: boolean;
  ready: boolean;
  selectable: boolean;
  filesPresent?: number;
  filesExpected?: number;
  /** usableStrings / source phrase total, one decimal; null when unknown. */
  coveragePercent: number | null;
  /** Selectable but not fully translated (show an "updating" hint). */
  partial: boolean;
  /** Translation progress: translatedStrings / totalStrings * 100 (string count). */
  translationProgress: number | null;
  /** Approval progress: approvedStrings / totalStrings * 100. */
  approvalProgress: number | null;
  /** Review/proofread progress: null unless the registry exposes a separate count. */
  reviewProgress: number | null;
  /** Website sync progress: share of expected translation files present on the website. */
  websiteSyncProgress: number | null;
  /** Human-readable completion band for the dropdown UI. */
  statusBand: string;
  /** Number of translated strings (Crowdin). */
  translatedStrings: number | null;
  /** Total translatable strings (Crowdin). */
  totalStrings: number | null;
  /** Number of approved strings (Crowdin). */
  approvedStrings: number | null;
  /** Strings outdated on Crowdin (not exposed by local exports; null unless known). */
  outdatedStrings: number | null;
};

type RegistryPhrases = {
  total?: number;
  translated?: number;
  preTranslateAppliedTo?: number;
  approved?: number;
};

type RegistryTarget = {
  crowdinId: string;
  crowdinLocale?: string | null;
  websiteLocale: string;
  nativeName?: string;
  englishName?: string;
  shortCode?: string;
  htmlLang?: string;
  enabled?: boolean;
  translationReady?: boolean;
  selectable?: boolean;
  translationProgress?: number | null;
  approvalProgress?: number | null;
  phrases?: RegistryPhrases | null;
  words?: { total?: number; translated?: number; preTranslateAppliedTo?: number; approved?: number } | null;
  filesPresent?: number;
  filesExpected?: number;
  usableStrings?: number;
};

type Registry = {
  generatedAt?: string;
  source?: string;
  project: {
    sourceLanguage: {
      crowdinId: string;
      crowdinLocale?: string | null;
      websiteLocale: string;
      nativeName?: string;
      englishName?: string;
      htmlLang?: string;
    };
    targetLanguages: RegistryTarget[];
    counts?: {
      configuredTargetLanguages?: number;
      translationReadyLanguages?: number;
      selectableTargetLanguages?: number;
      websiteLocales?: number;
    };
  };
};

const data = registry as Registry;

function shortFor(code: string, explicit?: string): string {
  if (explicit) return explicit;
  return code.split('-')[0].toUpperCase();
}

function progressBand(progress: number | null): string {
  if (progress === null) return 'Unknown';
  if (progress >= 100) return 'Complete';
  if (progress >= 80) return 'Nearly complete';
  if (progress >= 50) return 'In progress';
  if (progress >= 1) return 'Early progress';
  return 'Not started';
}

function stringProgress(entry: RegistryTarget): { translation: number | null; approval: number | null; translated: number | null; total: number | null; approved: number | null } {
  const phrases = entry.phrases ?? {};
  const total = typeof phrases.total === 'number' ? phrases.total : null;
  const translated = typeof phrases.translated === 'number' ? phrases.translated : null;
  const approved = typeof phrases.approved === 'number' ? phrases.approved : null;
  const translation = total && total > 0 && typeof translated === 'number' ? Math.round((translated / total) * 1000) / 10 : null;
  const approval = total && total > 0 && typeof approved === 'number' ? Math.round((approved / total) * 1000) / 10 : null;
  return { translation, approval, translated, total, approved };
}

function websiteSyncProgress(entry: RegistryTarget): number | null {
  const present = typeof entry.filesPresent === 'number' ? entry.filesPresent : null;
  const expected = typeof entry.filesExpected === 'number' ? entry.filesExpected : null;
  if (present === null || expected === null || expected === 0) return null;
  return Math.round((present / expected) * 100);
}


export function languageOptions(): LanguageOption[] {
  const source = data.project.sourceLanguage;
  const sourcePhraseTotal = sourcePhraseTotalFromRegistry();
  const options: LanguageOption[] = data.project.targetLanguages.map((entry) => {
    const eligibility = evaluateLanguageEligibility(entry, sourcePhraseTotal);
    const progress = stringProgress(entry);
    const sync = websiteSyncProgress(entry);
    return {
      code: entry.websiteLocale,
      crowdinId: entry.crowdinId,
      crowdinLocale: entry.crowdinLocale ?? null,
      label: entry.nativeName || entry.crowdinId,
      englishName: entry.englishName || entry.crowdinId,
      short: shortFor(entry.websiteLocale, entry.shortCode),
      htmlLang: entry.htmlLang || entry.websiteLocale,
      kind: 'target',
      enabled: entry.enabled !== false,
      ready: entry.translationReady === true,
      selectable: eligibility.selectable,
      partial: eligibility.partial,
      coveragePercent: eligibility.coveragePercent,
      translationProgress: entry.translationProgress ?? progress.translation,
      approvalProgress: entry.approvalProgress ?? progress.approval,
      reviewProgress: null,
      websiteSyncProgress: sync,
      statusBand: progressBand(progress.translation),
      translatedStrings: progress.translated,
      totalStrings: progress.total,
      approvedStrings: progress.approved,
      outdatedStrings: null,
      filesPresent: entry.filesPresent,
      filesExpected: entry.filesExpected
    };
  });
  options.push({
    code: source.websiteLocale,
    crowdinId: source.crowdinId,
    crowdinLocale: source.crowdinLocale ?? null,
    label: source.nativeName || source.crowdinId,
    englishName: source.englishName || source.crowdinId,
    short: shortFor(source.websiteLocale),
    htmlLang: source.htmlLang || source.websiteLocale,
    kind: 'source',
    enabled: true,
    ready: true,
    selectable: true,
    partial: false,
    coveragePercent: null,
    translationProgress: 100,
    approvalProgress: 100,
    reviewProgress: 100,
    websiteSyncProgress: 100,
    statusBand: 'Complete',
    translatedStrings: sourcePhraseTotal ?? null,
    totalStrings: sourcePhraseTotal ?? null,
    approvedStrings: sourcePhraseTotal ?? null,
    outdatedStrings: null,
    filesPresent: data.project.targetLanguages.length ? 6 : 0,
    filesExpected: 6
  });
  return options;
}


function sourcePhraseTotalFromRegistry(): number | null {
  const first = data.project.targetLanguages.find((entry) => typeof (entry as any).phrases?.total === 'number');
  return first ? (first as any).phrases.total : null;
}

export function languageOption(code: string): LanguageOption | null {
  return languageOptions().find((option) => option.code === code) ?? null;
}

export function availableLocaleCodes(): string[] {
  return languageOptions()
    .filter((option) => option.selectable)
    .map((option) => option.code);
}

export function isAvailableLocale(value: string | null | undefined): boolean {
  return typeof value === 'string' && availableLocaleCodes().includes(value);
}

export function defaultLocale(): string {
  const available = availableLocaleCodes();
  if (available.includes('vi')) return 'vi';
  const source = data.project.sourceLanguage.websiteLocale;
  if (available.includes(source)) return source;
  return available[0] ?? 'en';
}

export function htmlLangForLocale(locale: string): string {
  return languageOption(locale)?.htmlLang ?? locale;
}

export function languageCounts() {
  return {
    configuredTargetLanguages:
      data.project.counts?.configuredTargetLanguages ?? data.project.targetLanguages.length,
    translationReadyLanguages:
      data.project.counts?.translationReadyLanguages ??
      data.project.targetLanguages.filter((entry) => entry.translationReady).length,
    selectableTargetLanguages:
      data.project.counts?.selectableTargetLanguages ??
      data.project.targetLanguages.filter((entry) => entry.selectable).length,
    websiteLocales: availableLocaleCodes().length
  };
}

export function registryGeneratedAt(): string | null {
  return data.generatedAt ?? null;
}

export function registrySource(): string | null {
  return data.source ?? null;
}
