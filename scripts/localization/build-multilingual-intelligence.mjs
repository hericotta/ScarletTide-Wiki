#!/usr/bin/env node
/**
 * Build the multilingual localization-intelligence layer.
 *
 * Complements (does not replace) scripts/localization/build-intelligence.mjs,
 * which owns the Vietnamese corpus/metrics/coverage evidence. Inputs here are
 * all repository-tracked; no network access.
 *
 * Outputs under data/localization/intelligence/:
 *   translation-memory/{en,vi}.jsonl + index.json
 *   terminology/zeroera-terms.json
 *   source-context/index.json
 *   quality-rules/zeroera-quality-rules.json
 *   locale-profiles/<locale>.json
 *   vi-style-profile.json
 *
 * Usage: node scripts/localization/build-multilingual-intelligence.mjs [--check]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'data/localization/intelligence');
const CHECK = process.argv.includes('--check');

const TEXTMAP = 'data/source/StringCn_zh-Hans.textmap.json';
const EN_EXPORT = 'data/crowdin/en/data/source/StringCn_zh-Hans.textmap.json';
const VI_EXPORT = 'data/crowdin/vi/data/source/StringCn_zh-Hans.textmap.json';
const LANGUAGES = 'data/localization/languages.json';
const VI_CORPUS = 'data/localization/intelligence/vi-corpus.json';
const NORMALIZED_DIR = 'data/normalized';

const sha = (buffer) => createHash('sha256').update(buffer).digest('hex');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const zh = readJson(TEXTMAP);
const en = readJson(EN_EXPORT);
const vi = readJson(VI_EXPORT);
const languages = readJson(LANGUAGES);
const viCorpus = readJson(VI_CORPUS);

const enabledLocales = (languages.project?.targetLanguages || []).map(
  (lang) => lang.websiteLocale || lang.crowdinLocale || lang.crowdinId
);

const written = [];
function emit(rel, value, { jsonl = false } = {}) {
  const file = path.join(OUT, rel);
  const text = jsonl ? value.map((row) => JSON.stringify(row)).join('\n') + '\n' : JSON.stringify(value, null, 2) + '\n';
  if (CHECK) {
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (current !== text) {
      console.error(`DRIFT ${rel}`);
      process.exitCode = 1;
    }
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  written.push(rel);
}

// ---------------------------------------------------------------------------
// 1. Translation memory (real parallel data only)
// ---------------------------------------------------------------------------
const enPairs = Object.keys(en)
  .filter((key) => en[key] && en[key].trim() && zh[key] && en[key] !== zh[key])
  .map((key) => ({ sourceKey: key, source: zh[key], target: en[key], origin: 'crowdin-export-en', state: 'translated' }));
const viPairs = Object.keys(vi)
  .filter((key) => vi[key] && vi[key].trim() && zh[key] && vi[key] !== zh[key])
  .map((key) => ({ sourceKey: key, source: zh[key], target: vi[key], origin: 'crowdin-export-vi', state: 'translated' }));
const viTablePairs = (viCorpus.segments || []).map((seg) => ({
  sourceKey: `${seg.file}#${seg.stringId}:${seg.key}`,
  source: seg.source,
  target: seg.target,
  origin: 'crowdin-xliff-vi',
  state: seg.state
}));

emit('translation-memory/en.jsonl', enPairs, { jsonl: true });
emit('translation-memory/vi.jsonl', [...viPairs, ...viTablePairs], { jsonl: true });
emit('translation-memory/index.json', {
  schemaVersion: 1,
  description: 'Parallel source→target pairs from committed Crowdin exports/XLIFF. Observation only; no pair is approved terminology.',
  sourceLanguage: 'zh-CN',
  inputs: Object.fromEntries(
    [TEXTMAP, EN_EXPORT, VI_EXPORT, VI_CORPUS].map((rel) => [rel, sha(fs.readFileSync(path.join(ROOT, rel)))])
  ),
  counts: { en: enPairs.length, vi: viPairs.length + viTablePairs.length, viTextmap: viPairs.length, viGameTables: viTablePairs.length }
});

// ---------------------------------------------------------------------------
// 2. Terminology observations (sourced, never marked approved)
// ---------------------------------------------------------------------------
const enumTerms = Object.keys(zh)
  .filter((key) => /^Enum\./.test(key) && en[key] && en[key] !== zh[key])
  .map((key) => ({
    sourceTerm: zh[key],
    sourceKey: key,
    observed: { 'zh-CN': zh[key], en: en[key], ...(vi[key] && vi[key] !== zh[key] ? { vi: vi[key] } : {}) },
    origin: 'source-enum',
    approvalStatus: 'source-string-not-glossary-approved'
  }));

const phraseCounts = new Map();
for (const pair of enPairs) {
  for (const match of pair.target.matchAll(/\b([A-Z][A-Za-z]+(?: [A-Z][A-Za-z]+){1,2})\b/g)) {
    const phrase = match[1];
    const entry = phraseCounts.get(phrase) || { count: 0, examples: [] };
    entry.count += 1;
    if (entry.examples.length < 3) entry.examples.push({ sourceKey: pair.sourceKey, source: pair.source.slice(0, 60), target: pair.target.slice(0, 80) });
    phraseCounts.set(phrase, entry);
  }
}
const frequentPhrases = [...phraseCounts.entries()]
  .filter(([, v]) => v.count >= 5)
  .sort((a, b) => b[1].count - a[1].count)
  .slice(0, 40)
  .map(([phrase, v]) => ({
    term: phrase,
    occurrencesInEn: v.count,
    examples: v.examples,
    origin: 'frequency-observation-en',
    approvalStatus: 'unapproved-observation'
  }));

emit('terminology/zeroera-terms.json', {
  schemaVersion: 1,
  description: 'Multilingual terminology observations. Nothing here is an approved glossary entry; the Crowdin glossary (749823) remains authoritative for approvals.',
  sourceLanguage: 'zh-CN',
  crowdinGlossaryId: 749823,
  caveats: [
    'Enum.* entries are official source strings (zh) and their committed English export; they are terminology evidence, not glossary approvals.',
    'Frequency phrases include sentence-initial noise; review before use.',
    'No translation is marked approved in this file.'
  ],
  enumTerms,
  frequentPhrases
});

// ---------------------------------------------------------------------------
// 3. Source context index (TextMap key → normalized entity)
// ---------------------------------------------------------------------------
const keyIndex = new Map();
function walk(value, file, trail) {
  if (Array.isArray(value)) return value.slice(0, 30000).forEach((item, i) => walk(item, file, `${trail}[${i}]`));
  if (!value || typeof value !== 'object') return;
  if (typeof value.key === 'string' && value.key.trim()) {
    const record = {
      file: file.replace(/\.json$/, ''),
      category: file.replace(/\.json$/, ''),
      ...(value.id !== undefined ? { id: value.id } : {}),
      ...(value.path ? { path: value.path } : {}),
      trail
    };
    const list = keyIndex.get(value.key) || [];
    if (list.length < 10) list.push(record);
    keyIndex.set(value.key, list);
  }
  for (const [k, v] of Object.entries(value)) walk(v, file, trail ? `${trail}.${k}` : k);
}
if (fs.existsSync(path.join(ROOT, NORMALIZED_DIR))) {
  for (const file of fs.readdirSync(path.join(ROOT, NORMALIZED_DIR)).filter((f) => f.endsWith('.json')).sort()) {
    walk(readJson(`${NORMALIZED_DIR}/${file}`), file, '');
  }
}
emit('source-context/index.json', {
  schemaVersion: 1,
  description: 'Reverse index from localization keys found in normalized game data to the entities that reference them.',
  sourceLanguage: 'zh-CN',
  textmap: TEXTMAP,
  keyCount: keyIndex.size,
  keys: Object.fromEntries([...keyIndex.entries()].sort(([a], [b]) => a.localeCompare(b)))
});

// ---------------------------------------------------------------------------
// 4. Locale profiles (authored linguistic rules; not data-derived)
// ---------------------------------------------------------------------------
const PROFILES = {
  en: { languageName: 'English', script: 'Latin', sentenceOrder: 'SVO', capitalization: 'Sentence case for prose; Title Case for proper nouns and skill names.', punctuation: 'Oxford comma in lists; straight quotes preferred; ellipsis as three dots.', numerals: 'Comma thousands separator, period decimal (1,234.5); percentages with % and no space.', mechanicsStyle: 'Imperative base verbs ("Deal", "Gain", "Restore"); conditionals with "If ... then ..." or "When ...".', register: 'Neutral game voice; second person for player-facing text.', placeholders: 'Preserve {0}, %s, and HTML tags exactly; never translate tag names.', commonPitfalls: ['Over-literal Chinese word order', 'Dropping implicit subjects instead of supplying "you"'], terminologyPolicy: 'Use established HoYoverse-style EN terms when they match the mechanic (CRIT Rate, CRIT DMG, Energy Recharge).' },
  vi: { languageName: 'Vietnamese', script: 'Latin (diacritics)', sentenceOrder: 'SVO; modifiers follow the noun.', capitalization: 'Capitalize the first word; game terms follow the observed VI corpus style profile (see vi-style-profile.json).', punctuation: 'Space after punctuation; keep Chinese full-width punctuation out of targets; use Vietnamese quotes when needed.', numerals: 'Dot thousands separator, comma decimal (1.234,5); % without space.', mechanicsStyle: 'Short verb-led clauses; use "gây", "hồi", "tăng", "giảm" consistently; keep condition before effect when the source does.', register: 'Mixed address system observed in corpus (cậu/anh/bạn/mình) — decide per character voice, not by frequency.', placeholders: 'Preserve {0}, %s, HTML tags; digits must match source exactly.', commonPitfalls: ['Sino-Vietnamese calques for skill names', 'Losing placeholder {0}', 'Mixing cooking/crafting vocabulary (13 live-confirmed defects exist)'], terminologyPolicy: 'Follow verified corpus decisions; never reuse one of the 13 confirmed-defective approved strings.' },
  zh: { languageName: 'Chinese Simplified', script: 'Han', sentenceOrder: 'SVO with topic-comment tolerance.', capitalization: 'Not applicable.', punctuation: 'Full-width punctuation.', numerals: 'Arabic numerals with Chinese units as in source.', mechanicsStyle: 'Source style is authoritative.', register: 'Source language — never modify.', placeholders: 'Preserve.', commonPitfalls: [], terminologyPolicy: 'Source of truth; do not alter.' },
  fr: { languageName: 'French', script: 'Latin', sentenceOrder: 'SVO; adjectives usually after nouns.', capitalization: 'Sentence case; French typographic spaces before : ; ? ! (narrow no-break space best).', punctuation: 'Use « guillemets »; non-breaking space before double punctuation.', numerals: 'Narrow no-break space thousands separator, comma decimal (1 234,5); % with no-break space.', mechanicsStyle: 'Infinitive or imperative consistently; "Inflige", "Rend", "Réduit"; avoid anglicisms when a French game term exists.', register: 'Vouvoiement for player-facing UI by default; tutoiement only for deliberate intimate voice.', placeholders: 'Preserve {0}, %s, tags; plural categories one/other.', commonPitfalls: ['Capitalizing every noun (English Title Case)', 'Missing French spaces before punctuation'], terminologyPolicy: 'Prefer official-style terms: Taux CRIT, DGT CRIT, Régénération d\'énergie.' },
  de: { languageName: 'German', script: 'Latin', sentenceOrder: 'Verb-second main clauses; verb-final subordinates.', capitalization: 'All nouns capitalized (mandatory).', punctuation: 'Straight quotes or „German“ quotes; comma before subordinate clauses.', numerals: 'Dot thousands separator, comma decimal (1.234,5); % with no space.', mechanicsStyle: 'Nominal style is common in games ("Verursacht ... Schaden") but keep sentences short; gender must agree with the buff/effect noun.', register: 'Siezen default; duzen only if the product voice explicitly uses informal address.', placeholders: 'Preserve; plural categories one/other.', commonPitfalls: ['Overlong compounds blocking UI', 'Dropping articles in conditionals'], terminologyPolicy: 'Use established terms: Kritische Trefferchance, Kritischer Schaden, Energieaufladung.' },
  it: { languageName: 'Italian', script: 'Latin', sentenceOrder: 'SVO; adjectives after nouns.', capitalization: 'Sentence case; lowercase days/months.', punctuation: 'Use « » or “ ” consistently; no space before punctuation.', numerals: 'Dot thousands separator, comma decimal (1.234,5); % with no space.', mechanicsStyle: 'Infinitive for action lists; third person for descriptions ("Infligge", "Recupera").', register: 'Dare del tu is common in games; be consistent per surface.', placeholders: 'Preserve; plural one/other.', commonPitfalls: ['Gender/number agreement errors on borrowed English terms', 'Mixing tu/lei'], terminologyPolicy: 'Tasso critico, Danno critico, Ricarica energia.' },
  'pt-PT': { languageName: 'Portuguese (Portugal)', script: 'Latin', sentenceOrder: 'SVO; adjectives after nouns.', capitalization: 'Sentence case; lowercase months.', punctuation: 'Use « » or “ ”; no space before punctuation.', numerals: 'Space or dot thousands separator, comma decimal per pt-PT norm; % with no space.', mechanicsStyle: 'Infinitive or third person consistently; "Causa", "Recupera", "Aumenta".', register: 'Third-person formal by default; avoid Brazilian gerund constructions.', placeholders: 'Preserve; plural one/other.', commonPitfalls: ['Brazilian vs European vocabulary (you must use pt-PT: "utilizador", not "usuário")', 'gerund "carregando" instead of "a carregar"'], terminologyPolicy: 'Taxa CRÍT, Dano CRÍT, Recarga de energia.' },
  ru: { languageName: 'Russian', script: 'Cyrillic', sentenceOrder: 'Free but SVO default; case system must reflect role.', capitalization: 'Sentence case; only first word of a title capitalized.' , punctuation: '«Guillemets», em dash for asides.', numerals: 'Space thousands separator, comma decimal (1 234,5); % with no space.', mechanicsStyle: 'Perfective/imperfective verb choice matters: "наносит" (deals) vs "наносит ... урон" recurring; use gerunds sparingly.', register: 'Neutral "вы" for UI; character voice may vary.', placeholders: 'Preserve; FOUR plural categories (one/few/many/other) per API.', commonPitfalls: ['Wrong plural form with counts', 'Translating placeholders'], terminologyPolicy: 'Шанс крит. удара, Крит. урон, Восстановление энергии.' },
  ja: { languageName: 'Japanese', script: 'Japanese (Han/Kana)', sentenceOrder: 'SOV with particles', capitalization: 'Not applicable.', punctuation: 'Full-width 。、 for prose; keep UI punctuation consistent with source.', numerals: 'No thousands separator by default; keep Arabic numerals; ％ or % per source.', mechanicsStyle: 'Use 〜する/〜するたびに consistently; avoid over-literal Chinese 四字熟語.', register: 'Polite UI (です・ます) for descriptions; character voice per persona.', placeholders: 'Preserve {0}, %s, tags; one plural category.', commonPitfalls: ['Chinese-style vocabulary leaking (e.g., 攻击力 → 攻撃力 is correct, but keep game terms)'], terminologyPolicy: '会心率, 会心ダメージ, 元素熟知, 元素チャージ効率 (HoYoverse-style terms).' },
  ko: { languageName: 'Korean', script: 'Hangul', sentenceOrder: 'SOV', capitalization: 'Not applicable.', punctuation: 'Standard Korean punctuation; avoid Chinese full-width marks.', numerals: 'Comma thousands separator; % no space.', mechanicsStyle: 'Use consistent verb endings (합니다체 for UI descriptions); keep numeric expressions compact.', register: 'Formal polite for UI; character voice may vary.', placeholders: 'Preserve; one plural category.', commonPitfalls: ['Mixing 해요체/합니다체', 'Translating placeholder names'], terminologyPolicy: '치명타 확률, 치명타 피해, 원소 충전 효율.' },
  id: { languageName: 'Indonesian', script: 'Latin', sentenceOrder: 'SVO', capitalization: 'Sentence case.', punctuation: 'Standard Latin punctuation.', numerals: 'Dot thousands separator, comma decimal (1.234,5); % no space.', mechanicsStyle: 'Use base/active verbs consistently: "Menyebabkan", "Memulihkan", "Meningkatkan"; avoid overly literal Chinese compounds.', register: 'Neutral formal "Anda" for UI; informal only for voice.', placeholders: 'Preserve; one plural category.', commonPitfalls: ['Malay vs Indonesian vocabulary', 'Inconsistent Anda/kamu'], terminologyPolicy: 'Peluang KRIT, DMG KRIT, Pengisian Energi.' },
  th: { languageName: 'Thai', script: 'Thai', sentenceOrder: 'SVO', capitalization: 'Not applicable.', punctuation: 'No spaces between words; a space marks clause breaks; use Thai numerals only if source does.', numerals: 'Arabic numerals with comma thousands separator; % no space.', mechanicsStyle: 'Keep it compact for UI; use ให้/ได้รับ/เพิ่มขึ้น consistently; avoid literal Chinese compounds.', register: 'Neutral polite; particles ครับ/ค่ะ only where voice allows.', placeholders: 'Preserve; one plural category.', commonPitfalls: ['Over-spacing', 'Mixing Thai and English mechanic verbs randomly'], terminologyPolicy: 'อัตราคริติคอล, ดาเมจคริติคอล, การฟื้นฟูพลังงาน.' }
};
for (const locale of Object.keys(PROFILES)) {
  emit(`locale-profiles/${locale}.json`, {
    schemaVersion: 1,
    locale,
    origin: 'authored-style-rules',
    verified: false,
    note: 'Authored linguistic guidance, not data-derived statistics. Native-speaker review required before production approval.',
    ...PROFILES[locale]
  });
}
const missingProfiles = enabledLocales.filter((locale) => !PROFILES[locale]);
const extraProfiles = Object.keys(PROFILES).filter((locale) => !enabledLocales.includes(locale));

// ---------------------------------------------------------------------------
// 5. Quality rules (machine-readable)
// ---------------------------------------------------------------------------
emit('quality-rules/zeroera-quality-rules.json', {
  schemaVersion: 1,
  description: 'Machine-checkable rules for the ZeroERA three-layer QA (semantic, linguistic, technical).',
  sourceLanguage: 'zh-CN',
  criticalFailuresOverrideScore: true,
  scoring: {
    weights: { semanticAccuracy: 30, mechanicalAccuracy: 25, linguisticNaturalness: 20, terminologyConsistency: 15, technicalIntegrity: 10 },
    bands: { rejectBelow: 80, revisionBelow: 90, reviewBelow: 95, highQualityFrom: 95 }
  },
  technicalRules: [
    { id: 'TECH-001', rule: 'placeholder-set-equal', severity: 'critical', detail: 'Set of {n}, %s, %d, <tag> tokens must equal the source set.' },
    { id: 'TECH-002', rule: 'digit-sequence-preserved', severity: 'critical', detail: 'Every numeric literal (incl. percentages) must appear in the target unless the source is a placeholder.' },
    { id: 'TECH-003', rule: 'no-han-in-non-zh-target', severity: 'major', exemptLocales: ['ja'], detail: 'Targets of locales that do not use Han in their script must not contain Han characters (ja is exempt: kanji is expected). Proper nouns require review.' },
    { id: 'TECH-004', rule: 'target-not-source-echo', severity: 'critical', detail: 'Target must not equal the source unless the source is a proper noun or symbol.' },
    { id: 'TECH-005', rule: 'target-not-empty', severity: 'critical', detail: 'Empty target is untranslated, never complete.' },
    { id: 'TECH-006', rule: 'markup-balanced', severity: 'critical', detail: 'HTML/rich-text tags must be balanced and identical to source tag set.' },
    { id: 'TECH-007', rule: 'json-valid-and-utf8', severity: 'critical', detail: 'Candidate files must be valid JSON and valid UTF-8 without replacement chars.' },
    { id: 'TECH-008', rule: 'key-preserved', severity: 'critical', detail: 'Source key/string id must be preserved exactly; no renumbering.' },
    { id: 'TECH-009', rule: 'plural-categories', severity: 'major', detail: 'Plural forms must use the categories declared by the project API for the locale.' }
  ],
  linguisticRules: [
    { id: 'LING-001', rule: 'native-word-order', severity: 'major' },
    { id: 'LING-002', rule: 'consistent-register', severity: 'major' },
    { id: 'LING-003', rule: 'glossary-consistency', severity: 'major' },
    { id: 'LING-004', rule: 'no-awkward-literal-copy', severity: 'minor' }
  ],
  semanticRules: [
    { id: 'SEM-001', rule: 'effect-direction-preserved', severity: 'critical' },
    { id: 'SEM-002', rule: 'condition-preserved', severity: 'critical' },
    { id: 'SEM-003', rule: 'target-and-duration-preserved', severity: 'critical' },
    { id: 'SEM-004', rule: 'no-invented-mechanics', severity: 'critical' },
    { id: 'SEM-005', rule: 'character-identity-preserved', severity: 'critical' }
  ],
  placeholderPatterns: ['\\{[A-Za-z0-9_]+\\}', '%[sdif]', '<[^>]+>'],
  pluralCategories: Object.fromEntries(
    (languages.project?.targetLanguages || []).map((lang) => [
      lang.websiteLocale || lang.crowdinId,
      [...new Intl.PluralRules(lang.htmlLang || lang.crowdinLocale || lang.crowdinId).resolvedOptions().pluralCategories].sort()
    ]).concat([[languages.project?.sourceLanguage?.websiteLocale || 'zh-CN', ['other']]])
  ),
  pluralCategoriesSource:
    'CLDR via Intl.PluralRules (offline, dynamic per locale). Cross-checked 2026-12-10 against the Crowdin API project read (ru = one/few/many/other, ja/ko/th/id/vi = other, en/fr/de/it/pt-PT = one/other).'
});

// ---------------------------------------------------------------------------
// 6. Vietnamese style profile (machine-readable, extends the observed metrics)
// ---------------------------------------------------------------------------
const metrics = readJson('data/localization/intelligence/vi-style-metrics.json');
emit('vi-style-profile.json', {
  schemaVersion: 1,
  description: 'Machine-readable Vietnamese style profile for ZeroERA. Rules are derived from the committed corpus metrics or marked authored; nothing here is an approval.',
  evidence: {
    corpus: 'data/localization/intelligence/vi-corpus.json',
    metrics: 'data/localization/intelligence/vi-style-metrics.json',
    terminologyObservations: 'data/localization/intelligence/vi-terminology-observations.json',
    humanStyleDoc: 'docs/localization/intelligence/vietnamese-style-profile.md'
  },
  observed: {
    corpusSegments: metrics.corpusSegments,
    lengthRatio: metrics.lengthRatio,
    proseLengthRatio: metrics.prose?.lengthRatio ?? null,
    addressTermsMixed: true
  },
  rules: [
    { id: 'VI-R01', rule: 'Do not reuse any of the 13 live-confirmed defective approved strings (docs/localization/retranslation/vi-retranslation-inventory.md).', origin: 'evidence', priority: 'critical' },
    { id: 'VI-R02', rule: 'Keep game terms consistent with the verified corpus terminology; prefer the established VI rendering over a new calque.', origin: 'evidence', priority: 'high' },
    { id: 'VI-R03', rule: 'Choose address terms per speaker/relationship; the corpus mixes cậu/anh/bạn/mình and cannot assign pronouns automatically.', origin: 'evidence', priority: 'high' },
    { id: 'VI-R04', rule: 'Target length is typically 3.6–3.8x source for prose; treat that as layout risk signal, not a rule.', origin: 'evidence', priority: 'medium' },
    { id: 'VI-R05', rule: 'Prefer native Vietnamese syntax (SVO, modifiers after nouns) over Chinese word order.', origin: 'authored', priority: 'high' },
    { id: 'VI-R06', rule: 'Keep placeholders and digits identical to source; 13 approved strings already violate this.', origin: 'evidence', priority: 'critical' },
    { id: 'VI-R07', rule: 'Use Sino-Vietnamese terms only when they are established game terms; otherwise natural Vietnamese.', origin: 'authored', priority: 'medium' }
  ]
});

if (!CHECK) {
  console.log(`wrote ${written.length} files under data/localization/intelligence/`);
  for (const rel of written) console.log(`  ${rel}`);
  console.log(`enabled locales: ${enabledLocales.join(', ')}`);
  if (missingProfiles.length) console.log(`WARN missing locale profiles: ${missingProfiles.join(', ')}`);
  if (extraProfiles.length) console.log(`NOTE profiles not enabled in project: ${extraProfiles.join(', ')}`);
  console.log(`source-context keys indexed: ${keyIndex.size}`);
}
