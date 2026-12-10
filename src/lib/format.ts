import { t, type Locale } from './i18n';

export type Localized = {
  key?: string | null;
  zh?: string | null;
  vi?: string | null;
  en?: string | null;
  viSource?: string | null;
  enSource?: string | null;
  translations?: Record<string, string>;
  translationSources?: Record<string, string>;
};

export function translationSourceLabel(locale: Locale, source: string | null | undefined): string {
  if (!source) return '';
  const labels: Record<string, Record<Locale, string>> = {
    crowdin: { vi: 'Crowdin', en: 'Crowdin', zh: 'Crowdin' },
    secondary: { vi: 'Nguồn thứ cấp', en: 'Secondary source', zh: '次要来源' },
    'reuse-crowdin': { vi: 'Dùng lại bản dịch Crowdin khớp chính xác', en: 'Reused exact Crowdin translation', zh: '复用完全一致的 Crowdin 译文' },
    'reuse-secondary': { vi: 'Dùng lại bản dịch thứ cấp khớp chính xác', en: 'Reused exact secondary translation', zh: '复用完全一致的次要译文' },
    'legacy-dist-v30': { vi: 'TextMap VI cũ (DIST v30)', en: 'Legacy VI TextMap (DIST v30)', zh: '旧版 VI TextMap（DIST v30）' },
    'reuse-legacy': { vi: 'Dùng lại bản dịch cũ khớp chính xác', en: 'Reused exact legacy translation', zh: '复用完全一致的旧版译文' },
    'hero-name': { vi: 'Tên EN từ Hero.NameEng', en: 'Hero.NameEng source', zh: 'Hero.NameEng 来源' }
  };
  return labels[source]?.[locale] ?? source;
}

export type DisplayValue = {
  text: string | null;
  fallback: boolean;
  missing: boolean;
  locale: Locale;
  resolvedLocale: Locale | null;
};

export function display(value: Localized | null | undefined, locale: Locale): DisplayValue {
  if (!value) return { text: null, fallback: false, missing: true, locale, resolvedLocale: null };
  const generic = value.translations?.[locale];
  if (generic && generic.trim()) {
    return { text: generic, fallback: false, missing: false, locale, resolvedLocale: locale };
  }
  if (locale === 'vi' || locale === 'zh' || locale === 'en') {
    const direct = value[locale];
    if (direct && direct.trim()) {
      return { text: direct, fallback: false, missing: false, locale, resolvedLocale: locale };
    }
  }
  const zh = value.zh && value.zh.trim() ? value.zh : null;
  if (zh) return { text: zh, fallback: locale !== 'zh', missing: false, locale, resolvedLocale: 'zh' };
  const vi = value.vi && value.vi.trim() ? value.vi : null;
  if (vi) return { text: vi, fallback: locale !== 'vi', missing: false, locale, resolvedLocale: 'vi' };
  const en = value.en && value.en.trim() ? value.en : null;
  if (en) return { text: en, fallback: locale !== 'en', missing: false, locale, resolvedLocale: 'en' };
  return { text: null, fallback: false, missing: true, locale, resolvedLocale: null };
}

export function displayName(entity: { name?: Localized | null } | null | undefined, locale: Locale): DisplayValue {
  return display(entity?.name, locale);
}

export function displayText(value: Localized | null | undefined, locale: Locale, missingLabel = '—'): string {
  return display(value, locale).text ?? missingLabel;
}

export function sourceLabel(entity: { provenance?: { sourceTable?: string; originalId?: unknown } } | null | undefined): string {
  const table = entity?.provenance?.sourceTable;
  const id = entity?.provenance?.originalId;
  if (!table && (id === undefined || id === null)) return '—';
  return `${table ?? 'source'} #${id ?? '—'}`;
}

export function localeTag(locale: Locale): string {
  return locale === 'vi' ? 'vi-VN' : locale === 'zh' ? 'zh-CN' : 'en-US';
}

export function formatNumber(
  value: number | string | null | undefined,
  locale: Locale = 'en'
): string {
  if (value === null || value === undefined || value === '') return '—';
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return String(value);
  return new Intl.NumberFormat(localeTag(locale)).format(numeric);
}

export type ValueUnit = 'flat' | 'percent' | 'permille' | 'ratio';

/** Trim trailing zeros while keeping exact permille/ratio results (25‰ → 2.5, 100‰ → 10). */
export function trimDecimal(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(/0+$/, '').replace(/\.$/, '');
}

/**
 * Format a value whose unit semantics are known. Conversion happens exactly
 * once here: permille (‰) divides by 10 to become percent, ratio multiplies
 * by 100. Flat/count values are never converted.
 */
export function formatTypedValue(
  value: number | string | null | undefined,
  unit: ValueUnit,
  locale: Locale = 'en'
): string {
  if (value === null || value === undefined || value === '') return '—';
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return String(value);
  if (unit === 'permille') return `${trimDecimal(numeric / 10)}%`;
  if (unit === 'ratio') return `${trimDecimal(numeric * 100)}%`;
  if (unit === 'percent') return `${trimDecimal(numeric)}%`;
  return formatNumber(numeric, locale);
}

export function formatPermilleAsPercent(
  value: number | string | null | undefined,
  locale: Locale = 'en'
): string {
  return formatTypedValue(value, 'permille', locale);
}

/**
 * Format a month/day birthday (raw "M.D" string preferred; numeric input is
 * split on '.' and is ambiguous for values like 2.10, so callers should pass
 * the raw string when available). No year is invented and no timezone shift
 * can move the day.
 */
export function formatBirthday(raw: string | number | null | undefined, locale: Locale): string {
  if (raw === null || raw === undefined || raw === '') return '—';
  const parts = String(raw).split('.');
  if (parts.length !== 2) return '—';
  const month = Number(parts[0]);
  const day = Number(parts[1]);
  if (!Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12 || day < 1 || day > 31) {
    return '—';
  }
  // Natural locale order with the locale's own month name: "February 5" (en),
  // "5 tháng 2" (vi). No year is invented; UTC pins the calendar day.
  const date = new Date(Date.UTC(2000, month - 1, day));
  return new Intl.DateTimeFormat(localeTag(locale), {
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC'
  }).format(date);
}

/**
 * Format an ISO timestamp (e.g. meta.generatedAt) for display in the active
 * locale. Returns null for missing/invalid values so callers can hide the
 * row instead of rendering a broken date. Unlike birthdays, timestamps are
 * instants, so the viewer's timezone conversion is applied intentionally.
 */
export function formatTimestamp(value: string | number | Date | null | undefined, locale: Locale): string | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(localeTag(locale), { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

/**
 * Global rarity display: repeated star glyphs instead of "n★" (3★ → ★★★).
 * The numeric rarity value in data is never changed; filters and sorting keep
 * using the raw value. This is the single shared renderer for the whole site.
 */
export function rarityLabel(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const count = Number(value);
  if (!Number.isFinite(count)) return String(value);
  const stars = Math.round(count);
  if (stars < 1) return `${value}★`;
  return '★'.repeat(stars);
}

export function rarityLevelsLabel(levels: Array<number | string | null | undefined>): string {
  const unique = [...new Set(levels.filter((v) => v !== null && v !== undefined && v !== '').map(Number))]
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);
  return unique.map((level) => rarityLabel(level)).join(' · ');
}

export function prettyJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

export function shortJson(value: unknown, length = 160): string {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (!text) return '—';
  return text.length > length ? `${text.slice(0, length)}…` : text;
}

const storyKindKeys = {
  avg: 'story.kind.avg',
  chapter: 'story.kind.chapter',
  'crew-topic': 'story.kind.crew-topic',
  'crew-line': 'story.kind.crew-line',
  'crew-reply': 'story.kind.crew-reply',
  hobby: 'story.kind.hobby',
  letter: 'story.kind.letter',
  moment: 'story.kind.moment',
  touch: 'story.kind.touch',
  voice: 'story.kind.voice',
  'npc-voice': 'story.kind.npc-voice'
} as const;

export function storyKindLabel(locale: Locale, kind: string): string {
  const key = storyKindKeys[kind as keyof typeof storyKindKeys];
  return key ? t(locale, key) : kind;
}

export function recipeKindLabel(locale: Locale, kind: string): string {
  if (kind === 'compose') return t(locale, 'recipes.composeOnly');
  if (kind === 'recipe') return t(locale, 'recipes.recipeOnly');
  return kind;
}

export function typeTone(type: string): string {
  switch (type) {
    case 'character':
      return 'chip-ember';
    case 'tidemark':
      return 'chip-gold';
    case 'skill':
      return 'chip-gold';
    case 'equipment':
      return 'chip-jade';
    case 'item':
    case 'source-item':
      return 'chip';
    case 'enemy':
      return 'chip-ember';
    case 'buff':
      return 'chip-gold';
    case 'drop':
      return 'chip';
    case 'recipe':
      return 'chip-jade';
    case 'story':
      return 'chip';
    default:
      return 'chip';
  }
}

export function typeLabel(locale: Locale, type: string): string {
  const labels: Record<string, Record<Locale, string>> = {
    character: { vi: 'Nhân vật', en: 'Character', zh: '角色' },
    'tidemark': { vi: 'Vết Triều', en: 'Tidemark', zh: '汐痕' },
    skill: { vi: 'Kỹ năng', en: 'Skill', zh: '技能' },
    equipment: { vi: 'Trang bị', en: 'Equipment', zh: '装备' },
    item: { vi: 'Vật phẩm', en: 'Item', zh: '物品' },
    'source-item': { vi: 'Vật phẩm nguồn', en: 'Source item', zh: '源物品' },
    enemy: { vi: 'Kẻ địch', en: 'Enemy', zh: '敌人' },
    buff: { vi: 'Hiệu ứng', en: 'Buff', zh: '增益' },
    drop: { vi: 'Rơi', en: 'Drop', zh: '掉落' },
    recipe: { vi: 'Công thức', en: 'Recipe', zh: '配方' },
    story: { vi: 'Cốt truyện', en: 'Story', zh: '剧情' }
  };
  return labels[type]?.[locale] ?? type;
}
