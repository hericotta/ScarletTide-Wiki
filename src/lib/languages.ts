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


export function languageOptions(): LanguageOption[] {
  const source = data.project.sourceLanguage;
  const sourcePhraseTotal = sourcePhraseTotalFromRegistry();
  const options: LanguageOption[] = data.project.targetLanguages.map((entry) => {
    const eligibility = evaluateLanguageEligibility(entry, sourcePhraseTotal);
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
    coveragePercent: null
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
