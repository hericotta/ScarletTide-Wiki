import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

import { loadCrowdinTranslations } from './localization/crowdin-translations.mjs';
import { pinyin } from 'pinyin-pro';

const ROOT = process.cwd();
const SOURCE_DIR = path.join(ROOT, 'data', 'source');
const SECONDARY_DIR = path.join(ROOT, 'data', 'secondary');
const TABLES_DIR = path.join(SOURCE_DIR, 'game-tables', 'ScarletTide-ZeroEra-GameTables');
const SPLASH_REGISTRY_PATH = path.join(ROOT, 'data', 'assets', 'splash-registry.json');
const SKILL_ICON_REGISTRY_PATH = path.join(ROOT, 'data', 'assets', 'skill-icon-registry.json');
const OUT_DIR = path.join(ROOT, 'data', 'normalized');

const TABLES = [
  'Goods',
  'Res',
  'Equip',
  'Recipe',
  'SubCard',
  'Box',
  'EquipMaterial',
  'SubCardMaterial',
  'UnionGoods',
  'ItemCompose'
];

const SOURCE_NAME_KEY = {
  Goods: { name: 'StringID', desc: 'StringDesID' },
  Res: { name: 'StringID', desc: 'DesStringID' },
  Equip: { name: 'StringID', desc: null },
  Recipe: { name: 'StringID', desc: 'DesStringID' },
  SubCard: { name: 'Name', desc: 'Description' },
  Box: { name: 'StringID', desc: 'StringDesID' },
  UnionGoods: { name: 'Name', desc: 'Des' },
  ItemCompose: { name: null, desc: null },
  EquipMaterial: { name: null, desc: null },
  SubCardMaterial: { name: null, desc: null }
};

const TABLES_WITHOUT_LOCALIZED_NAME = new Set(['ItemCompose', 'EquipMaterial', 'SubCardMaterial']);

const VI_CORRECTIONS = [
  { from: 'Lưu Phong', to: 'Liufeng', reason: 'Canonical hero identifier Liufeng (Hero.DataName).' },
  { from: 'Yongzhou', to: 'Oday', reason: 'Canonical hero identifier Oday (Hero.DataName).' }
];
const viCorrectionCounts = new Map();

/**
 * The same non-canonical hero readings can appear in English secondary-source
 * text (e.g. "Yongzhou's Journal"). The canonical English name is Hero.NameEng,
 * so the EN display text uses the same replacement without touching Crowdin.
 */
function correctEn(value) {
  if (value === null || value === undefined) return value;
  return String(value).split('Yongzhou').join('Oday');
}

function applyNameCorrections(value, counts) {
  if (value === null || value === undefined) return value;
  let text = String(value);
  for (const correction of VI_CORRECTIONS) {
    if (!text.includes(correction.from)) continue;
    const occurrences = text.split(correction.from).length - 1;
    text = text.split(correction.from).join(correction.to);
    if (counts) {
      const label = `${correction.from} → ${correction.to}`;
      counts.set(label, (counts.get(label) ?? 0) + occurrences);
    }
  }
  return text;
}

function correctVi(value) {
  return applyNameCorrections(value, viCorrectionCounts);
}

/** Same correction for lookup indexes: applied silently, never double-counted. */
function correctViSilent(value) {
  return applyNameCorrections(value, null);
}

function correctViTextIndex(index) {
  for (const [source, target] of index.byText) index.byText.set(source, correctViSilent(target));
  return index;
}

function fail(message) {
  console.error(`\nBUILD FAILED: ${message}\n`);
  process.exit(1);
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch (error) {
    fail(`Cannot parse ${file}: ${error.message}`);
  }
}

function writeJson(name, value) {
  fs.writeFileSync(path.join(OUT_DIR, name), JSON.stringify(value, null, 2) + '\n');
  return fs.statSync(path.join(OUT_DIR, name)).size;
}

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function slug(value) {
  return String(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function decodeXml(value) {
  return String(value)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function normalizeResname(value) {
  let key = decodeXml(value || '').trim();
  for (let i = 0; i < 3; i += 1) {
    if (key.length >= 2 && key.startsWith('"') && key.endsWith('"')) {
      key = key.slice(1, -1).trim();
    }
  }
  return key;
}

function collapse(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function xmlAttr(attrs, name) {
  const match = attrs.match(new RegExp(`${name}\\s*=\\s*"([^"]*)"`));
  return match ? decodeXml(match[1]) : null;
}

function tagContent(body, tag) {
  const match = body.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`));
  return match ? decodeXml(match[1]).trim() : '';
}

function loadXliff(file, zhMap) {
  const xml = fs.readFileSync(file, 'utf8');
  const units = [];
  const unitRe = /<trans-unit\b([^>]*)>([\s\S]*?)<\/trans-unit>/g;
  let match;
  while ((match = unitRe.exec(xml))) {
    const attrs = match[1];
    const body = match[2];
    const targetMatch = body.match(/<target\b([^>]*)>([\s\S]*?)<\/target>/);
    units.push({
      id: xmlAttr(attrs, 'id'),
      rawResname: xmlAttr(attrs, 'resname') || '',
      key: normalizeResname(xmlAttr(attrs, 'resname') || ''),
      approved: xmlAttr(attrs, 'approved'),
      source: tagContent(body, 'source'),
      target: targetMatch ? decodeXml(targetMatch[2]).trim() : '',
      state: targetMatch ? xmlAttr(targetMatch[1], 'state') : null
    });
  }

  const byKey = new Map();
  const states = {};
  const contextKeys = new Set();
  const whitespaceOnlyKeys = new Set();
  const trimmedZhKeys = new Set([...zhMap.keys()].filter((key) => key !== key.trim()).map((key) => key.trim()));
  let targetEqualsSource = 0;
  let quotedResnames = 0;
  let sourceMismatches = 0;
  const sourceMismatchSamples = [];

  for (const unit of units) {
    if (/\s/.test(unit.rawResname) && /^".*"$/.test(unit.rawResname)) {
      // still counted below if the decoded value is quoted
    }
    if (unit.rawResname.trim().startsWith('"') && unit.rawResname.trim().endsWith('"')) {
      quotedResnames += 1;
    }
    states[unit.state || 'none'] = (states[unit.state || 'none'] || 0) + 1;
    if (unit.target && unit.target === unit.source) targetEqualsSource += 1;

    if (!unit.key) continue;
    if (!zhMap.has(unit.key)) {
      if (trimmedZhKeys.has(unit.key)) whitespaceOnlyKeys.add(unit.key);
      else contextKeys.add(unit.key);
      continue;
    }
    if (unit.source && collapse(zhMap.get(unit.key)) !== collapse(unit.source)) {
      sourceMismatches += 1;
      if (sourceMismatchSamples.length < 10) {
        sourceMismatchSamples.push({
          key: unit.key,
          xliffSource: unit.source.slice(0, 120),
          textmapSource: String(zhMap.get(unit.key)).slice(0, 120)
        });
      }
    }
    if (!byKey.has(unit.key)) byKey.set(unit.key, []);
    byKey.get(unit.key).push(unit);
  }

  const vi = {};
  const conflicts = [];
  const duplicates = [];
  let usableKeys = 0;

  for (const [key, list] of byKey) {
    const targets = [...new Set(list.map((u) => u.target).filter(Boolean))];
    if (list.length > 1) duplicates.push({ key, units: list.length });
    if (targets.length > 1) {
      conflicts.push({ key, targets: targets.slice(0, 5) });
      continue;
    }
    const chosen = list.find((u) => u.target && u.target !== u.source && ['translated', 'final'].includes(u.state));
    if (chosen && targets.length === 1) {
      const allMatch = list.every((u) => !u.source || collapse(u.source) === collapse(zhMap.get(key)));
      if (allMatch) {
        vi[key] = chosen.target;
        usableKeys += 1;
      }
    }
  }

  const matchedKeys = byKey.size;
  return {
    units,
    vi,
    stats: {
      units: units.length,
      rawResnames: new Set(units.map((u) => u.rawResname)).size,
      quotedResnames,
      normalizedKeys: new Set(units.map((u) => u.key)).size,
      matchedKeys,
      contextKeys: contextKeys.size,
      contextKeySamples: [...contextKeys].slice(0, 30),
      whitespaceOnlyKeys: whitespaceOnlyKeys.size,
      whitespaceOnlyKeySamples: [...whitespaceOnlyKeys],
      duplicateKeys: duplicates.length,
      duplicateExtraUnits: duplicates.reduce((sum, item) => sum + item.units - 1, 0),
      conflicts: conflicts.length,
      conflictKeys: conflicts.slice(0, 20),
      states,
      targetEqualsSource,
      usableKeys,
      missingKeys: Math.max(0, zhMap.size - usableKeys),
      sourceMismatches,
      sourceMismatchSamples,
      duplicatedKeySamples: duplicates.slice(0, 20)
    }
  };
}

let viSourceByKey = new Map();
let enSourceByKey = new Map();
let localeSources = new Map();

function genericTranslations(sourceText, zhMap, key) {
  const translations = {};
  const translationSources = {};
  for (const [locale, entry] of localeSources) {
    if (locale === 'zh') continue;
    const direct = key ? entry.byKey.get(key) : null;
    // Crowdin exports the source text for untranslated entries. An echo of the
    // Chinese source is not a translation and must fall back with a badge
    // instead of being labelled as the target language.
    const zhText = key ? zhMap.get(key) : sourceText;
    const directIsRealTranslation =
      typeof direct === 'string' &&
      direct.trim() !== '' &&
      collapse(direct) !== collapse(zhText ?? '');
    if (directIsRealTranslation) {
      // The canonical-name corrections apply to every VI projection, not only
      // to the direct vi map.
      translations[locale] = locale === 'vi' ? correctVi(direct) : direct;
      translationSources[locale] = 'crowdin';
      continue;
    }
    const reused = zhText ? entry.byText.get(collapse(zhText)) : null;
    if (reused) {
      translations[locale] = locale === 'vi' ? correctVi(reused) : reused;
      translationSources[locale] = 'reuse-crowdin';
    }
  }
  return { translations, translationSources };
}


/**
 * Latin display name for a voice actor: Chinese names become toneless pinyin
 * with capitalized syllables ("真理" -> "Zhen Li"), Latin names are returned
 * unchanged. Derived from the original Chinese, never from a Han-Vietnamese
 * rendering. Returns null when the source is empty or already Latin (the UI
 * then keeps the original Latin name).
 */
function cvPinyin(rawKey, zhMap) {
  const zh = rawKey ? zhMap.get(rawKey) : null;
  if (!zh || !/[\u4e00-\u9fff]/.test(zh)) return null;
  const syllables = pinyin(zh, { toneType: 'none', type: 'array' });
  return syllables
    .map((syllable) => (/^[a-z]/.test(syllable) ? syllable.charAt(0).toUpperCase() + syllable.slice(1) : syllable))
    .join(' ');
}

function localized(key, zhMap, viMap, enMap = new Map()) {
  const clean = typeof key === 'string' && key.length ? key : null;
  if (!clean) {
    return {
      zh: null,
      vi: null,
      en: null,
      key: null,
      viSource: null,
      enSource: null,
      translations: {},
      translationSources: {}
    };
  }
  const vi = viMap.get(clean) ?? null;
  const en = enMap.get(clean) ?? null;
  const { translations, translationSources } = genericTranslations(null, zhMap, clean);
  return {
    key: clean,
    zh: zhMap.get(clean) ?? null,
    vi,
    en,
    viSource: vi ? viSourceByKey.get(clean) ?? null : null,
    enSource: en ? enSourceByKey.get(clean) ?? null : null,
    translations,
    translationSources
  };
}

function entityPath(type, id) {
  return `/${type}/${encodeURIComponent(String(id))}`;
}

function safeText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

function verifySources() {
  const sumsFile = path.join(SOURCE_DIR, 'SHA256SUMS');
  if (!fs.existsSync(sumsFile)) fail('Missing data/source/SHA256SUMS');
  const lines = fs.readFileSync(sumsFile, 'utf8').trim().split(/\r?\n/).filter(Boolean);
  const verified = [];
  for (const line of lines) {
    const expected = line.slice(0, 64);
    const rel = line.slice(64).trim().replace(/^\*/, '');
    const file = path.resolve(ROOT, rel);
    if (!file.startsWith(ROOT + path.sep)) fail(`Source path escapes project root: ${rel}`);
    if (!fs.existsSync(file)) fail(`Missing source file: ${rel}`);
    const actual = sha256(file);
    if (actual !== expected) fail(`Source hash mismatch for ${rel}\n expected ${expected}\n actual   ${actual}`);
    verified.push({ file: rel, sha256: actual, bytes: fs.statSync(file).size, role: 'primary' });
  }
  return verified;
}

function verifySecondarySources() {
  const sumsFile = path.join(SECONDARY_DIR, 'SHA256SUMS');
  if (!fs.existsSync(sumsFile)) fail('Missing data/secondary/SHA256SUMS');
  const lines = fs.readFileSync(sumsFile, 'utf8').trim().split(/\r?\n/).filter(Boolean);
  const verified = [];
  for (const line of lines) {
    const expected = line.slice(0, 64);
    const rel = line.slice(64).trim().replace(/^\*/, '');
    const file = path.resolve(SECONDARY_DIR, rel);
    if (!file.startsWith(SECONDARY_DIR + path.sep)) fail(`Secondary source path escapes data/secondary: ${rel}`);
    if (!fs.existsSync(file)) fail(`Missing secondary translation file: ${rel}`);
    const actual = sha256(file);
    if (actual !== expected) fail(`Secondary source hash mismatch for ${rel}\n expected ${expected}\n actual   ${actual}`);
    verified.push({
      file: path.relative(ROOT, file),
      sha256: actual,
      bytes: fs.statSync(file).size,
      role: 'secondary'
    });
  }
  return verified;
}

function collectTextTranslations(rows, pairs) {
  const values = new Map();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    for (const [sourceField, targetField] of pairs) {
      const source = collapse(row[sourceField]);
      const target = String(row[targetField] ?? '').trim();
      if (!source || !target || target === source) continue;
      if (!values.has(source)) values.set(source, new Set());
      values.get(source).add(target);
    }
  }
  const byText = new Map();
  const ambiguous = [];
  for (const [source, targets] of values) {
    if (targets.size === 1) byText.set(source, [...targets][0]);
    else ambiguous.push({ source: source.slice(0, 120), targets: targets.size });
  }
  return { byText, ambiguous };
}

function collectCrowdinByText(vi, zhMap) {
  const values = new Map();
  for (const [key, target] of vi) {
    const source = collapse(zhMap.get(key));
    if (!source || !target) continue;
    if (!values.has(source)) values.set(source, new Set());
    values.get(source).add(target);
  }
  const byText = new Map();
  let ambiguous = 0;
  for (const [source, targets] of values) {
    if (targets.size === 1) byText.set(source, [...targets][0]);
    else ambiguous += 1;
  }
  return { byText, ambiguous };
}

function pickTextTranslation(text, ...maps) {
  const key = collapse(text);
  if (!key) return null;
  for (const map of maps) {
    const value = map.get(key);
    if (value) return value;
  }
  return null;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  console.log('Verifying immutable source hashes...');
  const verifiedSources = [...verifySources(), ...verifySecondarySources()];

  const zhFile = path.join(SOURCE_DIR, 'StringCn_zh-Hans.textmap.json');
  const itemFile = path.join(SOURCE_DIR, 'ZeroERA_Items_Original_zh-Hans.json');
  const xliffFile = path.join(SOURCE_DIR, 'Thủy Triều Đỏ_ ZeroERA_vi.xliff');
  const secondaryViFile = path.join(SECONDARY_DIR, 'game_items_vi.json');
  const secondaryEnFile = path.join(SECONDARY_DIR, 'game_items.json');
  const legacyViFile = path.join(SECONDARY_DIR, 'legacy-dist-v30', 'StringVi_Master.json');

  const zhObject = readJson(zhFile);
  const zhMap = new Map(Object.entries(zhObject));
  const zhRawKeyCount = zhMap.size;
  const itemRows = readJson(itemFile);

  const crowdinFileMap = readJson(path.join(ROOT, 'data', 'crowdin', 'file-map.json'));
  let languageRegistry = null;
  try {
    languageRegistry = readJson(path.join(ROOT, 'data', 'localization', 'languages.json'));
  } catch {
    languageRegistry = null;
  }
  const downloadedTranslations = loadCrowdinTranslations({
    root: ROOT,
    fileMap: crowdinFileMap,
    metadata: languageRegistry,
    sourceTextMap: zhMap
  });
  localeSources = downloadedTranslations.byWebsiteLocale;
  for (const warning of downloadedTranslations.warnings) console.warn(`WARN  ${warning}`);
  console.log(
    `Downloaded Crowdin languages: ${[...localeSources.keys()].join(', ') || 'none'}`
  );

  console.log('Parsing XLIFF (matched by exact resname/key)...');
  const xliff = loadXliff(xliffFile, zhMap);
  const downloadedVi = localeSources.get('vi');
  const crowdinVi = new Map([
    ...Object.entries(xliff.vi),
    ...(downloadedVi?.byKey ?? new Map())
  ]);

  console.log('Loading secondary item translations...');
  const secondaryViRows = readJson(secondaryViFile);
  const secondaryEnRows = readJson(secondaryEnFile);
  if (!Array.isArray(secondaryViRows) || !Array.isArray(secondaryEnRows)) {
    fail('Secondary item translation files must have array roots');
  }
  const secondaryViText = correctViTextIndex(collectTextTranslations(secondaryViRows, [
    ['name', 'name_vi'],
    ['description', 'description_vi']
  ]));
  const secondaryEnText = collectTextTranslations(secondaryEnRows, [
    ['name', 'name_en'],
    ['description', 'description_en']
  ]);
  const crowdinViText = collectCrowdinByText(crowdinVi, zhMap);
  for (const [source, target] of downloadedVi?.byText ?? []) {
    if (!crowdinViText.byText.has(source)) crowdinViText.byText.set(source, target);
  }
  correctViTextIndex(crowdinViText);
  const legacyViRows = readJson(legacyViFile);
  const legacyVi = new Map(Object.entries(legacyViRows));
  const legacyViText = correctViTextIndex(collectCrowdinByText(legacyVi, zhMap));
  for (const [source, target] of legacyViText.byText) {
    if (source === collapse(target)) legacyViText.byText.delete(source);
  }

  const viMap = new Map();
  viSourceByKey = new Map();
  for (const [key, zh] of zhMap) {
    if (crowdinVi.has(key)) {
      viMap.set(key, crowdinVi.get(key));
      viSourceByKey.set(key, 'crowdin');
      continue;
    }
    const secondary = pickTextTranslation(zh, secondaryViText.byText);
    if (secondary) {
      viMap.set(key, secondary);
      viSourceByKey.set(key, 'secondary');
      continue;
    }
    const reusedCrowdin = pickTextTranslation(zh, crowdinViText.byText);
    if (reusedCrowdin) {
      viMap.set(key, reusedCrowdin);
      viSourceByKey.set(key, 'reuse-crowdin');
      continue;
    }
    const legacy = legacyVi.get(key);
    if (legacy !== undefined && String(legacy).trim() && collapse(legacy) !== collapse(zh)) {
      viMap.set(key, legacy);
      viSourceByKey.set(key, 'legacy-dist-v30');
      continue;
    }
    const reusedLegacy = pickTextTranslation(zh, legacyViText.byText);
    if (reusedLegacy) {
      viMap.set(key, reusedLegacy);
      viSourceByKey.set(key, 'reuse-legacy');
    }
  }
  for (const [key, value] of viMap) viMap.set(key, correctVi(value));

  const secondaryViByItem = new Map();
  for (const row of secondaryViRows) {
    if (!row || row.id === undefined || row.id === null) continue;
    secondaryViByItem.set(`${row.id}|${row.type}`, row);
  }
  const secondaryEnByItem = new Map();
  for (const row of secondaryEnRows) {
    if (!row || row.id === undefined || row.id === null) continue;
    secondaryEnByItem.set(`${row.id}|${row.type}`, row);
  }

  const viSourceCounts = {};
  for (const source of viSourceByKey.values()) {
    viSourceCounts[source] = (viSourceCounts[source] ?? 0) + 1;
  }

  const tableData = {};
  const tableIndex = [];
  for (const file of fs.readdirSync(TABLES_DIR).filter((f) => f.endsWith('.json')).sort()) {
    const name = file.replace(/\.json$/, '');
    const filePath = path.join(TABLES_DIR, file);
    const rows = readJson(filePath);
    if (!Array.isArray(rows)) fail(`${name}.json root is not an array`);
    tableData[name] = rows;
    const fields = new Set();
    for (const row of rows) {
      if (row && typeof row === 'object' && !Array.isArray(row)) {
        for (const key of Object.keys(row)) fields.add(key);
      }
    }
    const idField = rows.length && rows[0] && typeof rows[0] === 'object' && 'ID' in rows[0] ? 'ID' : null;
    const ids = idField ? rows.map((row) => String(row[idField])) : [];
    tableIndex.push({
      name,
      file,
      records: rows.length,
      fields: fields.size,
      fieldNames: [...fields],
      idField,
      empty: rows.length === 0,
      duplicateIds: ids.length - new Set(ids).size,
      sha256: sha256(filePath),
      bytes: fs.statSync(filePath).size
    });
  }
  const totalRecords = tableIndex.reduce((sum, table) => sum + table.records, 0);
  console.log(`Loaded ${tableIndex.length} tables / ${totalRecords} records.`);

  const heroRows = tableData.Hero || [];
  const heroStarRows = tableData.HeroStar || [];
  const heroLevelRows = tableData.HeroLevel || [];
  const heroTalentRows = tableData.HeroTalentNode || [];
  const heroTalentLevelRows = tableData.HeroTalentLevel || [];
  const heroBreakRows = tableData.HeroBreak || [];
  const skillRows = tableData.Skill || [];
  const equipRows = tableData.Equip || [];
  const equipSuitRows = tableData.EquipSuit || [];
  const equipAttrRows = tableData.EquipAttr || [];
  const monsterRows = tableData.Monster || [];
  const monsterLevelRows = tableData.MonsterLevel || [];
  const monsterSkillRows = tableData.MonsterSkill || [];
  const monsterGrowthRows = tableData.MonsterGrowth || [];
  const unitRows = tableData.Unit || [];
  const subCardRows = tableData.SubCard || [];
  const subCardLevelRows = tableData.SubCardLevel || [];
  const subCardBreakRows = tableData.SubCardBreak || [];
  const subCardTalentRows = tableData.SubCardTalent || [];
  const subCardTalentLevelRows = tableData.SubCardTalentLevel || [];
  const subCardTalentPoolRows = tableData.SubCardTalentPool || [];
  const buffRows = tableData.Buff || [];
  const dropRows = tableData.Drop || [];
  const dropPoolRows = tableData.DropPool || [];
  const stageRows = tableData.Stage || [];
  const voiceRows = tableData.Voice || [];
  const crewTopicRows = tableData.CrewTopic || [];
  const crewLineRows = tableData.CrewLine || [];
  const crewReplyRows = tableData.CrewReply || [];
  const avgRows = tableData.AvgConfig || [];
  const chapterRows = tableData.ChapterSheet || [];
  const hobbyRows = tableData.HobbyDialogue || [];
  const letterRows = tableData.LetterTemplate || [];
  const momentRows = tableData.MomentPost || [];
  const touchRows = tableData.TouchLine || [];
  const npcVoiceRows = tableData.NPCVoice || [];
  const recipeRows = tableData.Recipe || [];
  const composeRows = tableData.ItemCompose || [];

  const downloadedEn = localeSources.get('en');
  const enMap = new Map(downloadedEn?.byKey ?? []);
  enSourceByKey = new Map([...enMap.keys()].map((key) => [key, 'crowdin']));
  for (const hero of heroRows) {
    if (enMap.has(hero.Name)) continue;
    if (hero.Name && hero.NameEng) {
      enMap.set(hero.Name, hero.NameEng);
      enSourceByKey.set(hero.Name, 'hero-name');
    }
  }
  for (const [key, zh] of zhMap) {
    if (enMap.get(key)) continue;
    const downloadedReuse = pickTextTranslation(zh, downloadedEn?.byText ?? new Map());
    if (downloadedReuse) {
      enMap.set(key, downloadedReuse);
      enSourceByKey.set(key, 'reuse-crowdin');
      continue;
    }
    const secondary = pickTextTranslation(zh, secondaryEnText.byText);
    if (secondary) {
      enMap.set(key, secondary);
      enSourceByKey.set(key, 'secondary');
    }
  }

  const heroById = new Map(heroRows.map((row) => [row.ID, row]));
  const heroName = new Map(heroRows.map((row) => [row.ID, localized(row.Name, zhMap, viMap, enMap)]));
  const skillByDataName = new Map();
  for (const skill of skillRows) {
    if (skill.DataName && !skillByDataName.has(skill.DataName)) skillByDataName.set(skill.DataName, skill);
  }
  const skillById = new Map(skillRows.map((skill) => [skill.ID, skill]));

  // Splash art is resolved through the checked-in local registry produced by
  // scripts/assets/originals.mjs from the verified R2 staging originals.
  //   {Base}_idle.webp          animated hero splash
  //   {Base}_FullArt-T.png      still hero splash
  //   {Base}Sub1_idle.webp      animated Tidemark splash
  //   {Base}Sub1_FullArt-T.png  still Tidemark splash
  // {Base} is the hero DataName without the _Data suffix (e.g. Serval_Data -> Serval).
  // Tidemark assets are keyed by the linked hero base, not the SubCard DataName.
  const splashRegistry = fs.existsSync(SPLASH_REGISTRY_PATH)
    ? JSON.parse(fs.readFileSync(SPLASH_REGISTRY_PATH, 'utf8'))
    : { assets: [] };
  const splashByBase = new Map();
  for (const entry of splashRegistry.assets) {
    if (!splashByBase.has(entry.base)) splashByBase.set(entry.base, []);
    splashByBase.get(entry.base).push(entry);
  }
  const splashFiles = new Set(splashRegistry.assets.map((entry) => entry.path));
  function splashBase(dataName) {
    return String(dataName || '').replace(/_Data$/i, '') || null;
  }
  function splashForBase(base) {
    if (!base) {
      return { base: null, animatedSrc: null, staticSrc: null, subAnimatedSrc: null, subStaticSrc: null };
    }
    const entries = splashByBase.get(base) ?? [];
    const find = (scope, mode) => entries.find((entry) => entry.scope === scope && entry.mode === mode)?.path ?? null;
    return {
      base,
      animatedSrc: find('character', 'dynamic'),
      staticSrc: find('character', 'static'),
      subAnimatedSrc: find('tidemark', 'dynamic'),
      subStaticSrc: find('tidemark', 'static')
    };
  }
  const skillIconRegistry = fs.existsSync(SKILL_ICON_REGISTRY_PATH)
    ? JSON.parse(fs.readFileSync(SKILL_ICON_REGISTRY_PATH, 'utf8'))
    : { icons: [] };
  const skillIconById = new Map(skillIconRegistry.icons.map((icon) => [icon.skillId, icon.path]));

  const talentLevelsByGroup = new Map();
  for (const row of heroTalentLevelRows) {
    if (!talentLevelsByGroup.has(row.LevelGroup)) talentLevelsByGroup.set(row.LevelGroup, []);
    talentLevelsByGroup.get(row.LevelGroup).push(row);
  }
  for (const rows of talentLevelsByGroup.values()) rows.sort((a, b) => a.Level - b.Level);

  const subCardLevelsByCard = new Map();
  for (const row of subCardLevelRows) {
    if (!subCardLevelsByCard.has(row.SubCardID)) subCardLevelsByCard.set(row.SubCardID, []);
    subCardLevelsByCard.get(row.SubCardID).push(row);
  }
  for (const rows of subCardLevelsByCard.values()) rows.sort((a, b) => a.Level - b.Level);

  const subCardBreaksByCard = new Map();
  for (const row of subCardBreakRows) {
    if (!subCardBreaksByCard.has(row.SubCardID)) subCardBreaksByCard.set(row.SubCardID, []);
    subCardBreaksByCard.get(row.SubCardID).push(row);
  }
  for (const rows of subCardBreaksByCard.values()) rows.sort((a, b) => a.BreakLevel - b.BreakLevel);

  const subCardTalentPoolById = new Map(subCardTalentPoolRows.map((row) => [row.ID, row]));
  const subCardTalentById = new Map(subCardTalentRows.map((row) => [row.ID, row]));
  const subCardTalentLevelsByTalent = new Map();
  for (const row of subCardTalentLevelRows) {
    if (!subCardTalentLevelsByTalent.has(row.SubCardTalentID)) subCardTalentLevelsByTalent.set(row.SubCardTalentID, []);
    subCardTalentLevelsByTalent.get(row.SubCardTalentID).push(row);
  }
  for (const rows of subCardTalentLevelsByTalent.values()) rows.sort((a, b) => a.Level - b.Level);

  console.log('Building Tidemarks (SubCard)...');
  const tidemarks = subCardRows.map((card) => {
    const levels = subCardLevelsByCard.get(card.ID) || [];
    const breaks = (subCardBreaksByCard.get(card.ID) || []).map((row) => ({
      ...row,
      starDesValue: localized(row.StarDes, zhMap, viMap, enMap)
    }));
    const poolIds = Array.isArray(card.UnlockTalentPools) ? card.UnlockTalentPools : [];
    const talents = [];
    const seenTalentIds = new Set();
    for (const poolId of poolIds) {
      const pool = subCardTalentPoolById.get(poolId);
      const entries = Array.isArray(pool?.TalentPools) ? pool.TalentPools : [];
      for (const entry of entries) {
        const talent = subCardTalentById.get(entry.ID);
        if (!talent || seenTalentIds.has(talent.ID)) continue;
        seenTalentIds.add(talent.ID);
        talents.push({
          id: talent.ID,
          poolId,
          weight: entry.Weight ?? null,
          icon: talent.Icon || null,
          type: talent.Type ?? null,
          name: localized(talent.Name, zhMap, viMap, enMap),
          description: localized(talent.Des, zhMap, viMap, enMap),
          comment: talent.Comment || null,
          levels: (subCardTalentLevelsByTalent.get(talent.ID) || []).map((level) => ({
            level: level.Level,
            attrs: level.AttrList || [],
            deduct: level.DeductList || [],
            id: level.ID
          })),
          raw: talent
        });
      }
    }
    const hero = heroById.get(card.HeroID) || null;
    const equipDesc = (Array.isArray(card.EquipDesc) ? card.EquipDesc : []).map((key, index) => ({
      tier: index,
      value: localized(key, zhMap, viMap, enMap)
    }));
    return {
      kind: 'tidemark',
      id: card.ID,
      path: entityPath('tide-scars', card.ID),
      slug: `tidemark-${card.ID}`,
      name: localized(card.Name, zhMap, viMap, enMap),
      description: localized(card.Description, zhMap, viMap, enMap),
      baseinfo: localized(card.Baseinfo, zhMap, viMap, enMap),
      story: localized(card.Cexprience, zhMap, viMap, enMap),
      dataName: card.DataName || null,
      rareLevel: card.RareLevel ?? null,
      heroId: card.HeroID ?? null,
      hero: hero
        ? { id: hero.ID, path: entityPath('characters', hero.ID), name: heroName.get(hero.ID) }
        : null,
      assets: splashForBase(splashBase(hero?.DataName)),
      equipDesc,
      equipBuff: card.EquipBuff || [],
      unlockTalentPools: poolIds,
      talents,
      levels,
      levelRange: levels.length ? { min: levels[0].Level, max: levels[levels.length - 1].Level } : null,
      breaks,
      breakRange: breaks.length ? { min: breaks[0].BreakLevel, max: breaks[breaks.length - 1].BreakLevel } : null,
      counts: {
        levels: levels.length,
        breaks: breaks.length,
        talents: talents.length,
        equipDescTiers: equipDesc.length
      },
      provenance: {
        sourceFile: 'ScarletTide-ZeroEra-GameTables.zip',
        sourceTable: 'SubCard',
        originalId: card.ID
      },
      raw: card
    };
  });
  const tidemarkById = new Map(tidemarks.map((card) => [card.id, card]));

  const sourceItems = [];
  const sourceItemsById = new Map();
  for (const table of TABLES) {
    const rows = tableData[table] || [];
    const keys = SOURCE_NAME_KEY[table];
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex];
      if (!row || row.ID === undefined) continue;
      const nameKey = keys?.name ? row[keys.name] : null;
      const descKey = keys?.desc ? row[keys.desc] : null;
      const name = localized(nameKey, zhMap, viMap, enMap);
      const description = localized(descKey, zhMap, viMap, enMap);
      const tableSlug = slug(table);
      const itemSlug = `${tableSlug}-${row.ID}`;
      const item = {
        key: `${table}:${row.ID}`,
        sourceTable: table,
        sourceId: row.ID,
        slug: itemSlug,
        path: `/source-items/${itemSlug}`,
        name: name.zh || row.Comment || `${table} #${row.ID}`,
        names: name,
        description,
        comment: row.Comment || null,
        icon: row.Icon || null,
        rareLevel: row.RareLevel ?? null,
        itemType: row.ItemType ?? null,
        hasLocalizedName: Boolean(name.zh),
        provenance: { sourceFile: 'ScarletTide-ZeroEra-GameTables.zip', sourceTable: table, row: rowIndex, originalId: row.ID },
        raw: row
      };
      sourceItems.push(item);
      if (!sourceItemsById.has(String(row.ID))) sourceItemsById.set(String(row.ID), []);
      sourceItemsById.get(String(row.ID)).push(item);
    }
  }

  const itemTypeSlugs = new Map();
  const items = itemRows.map((row, index) => {
    const typeSlug = slug(row.type || 'unknown');
    itemTypeSlugs.set(row.type, typeSlug);
    const id = String(row.id);
    const itemSlug = `itemdb-${id}-${typeSlug}`;
    const candidates = sourceItemsById.get(id) || [];
    const exact = candidates.filter((candidate) => candidate.name === row.name);
    const viNames = [...new Set(exact.map((candidate) => candidate.names.vi).filter(Boolean))];
    const secondaryVi = secondaryViByItem.get(`${id}|${row.type}`) || null;
    const secondaryEn = secondaryEnByItem.get(`${id}|${row.type}`) || null;
    const crowdinName = viNames.length === 1 ? viNames[0] : null;
    const directSecondaryName = correctVi(String(secondaryVi?.name_vi ?? '').trim());
    const nameVi = crowdinName || (directSecondaryName && directSecondaryName !== row.name ? directSecondaryName : null);
    const nameViSource = crowdinName ? 'crowdin' : nameVi ? 'secondary' : null;
    const secondaryNameEn = correctEn(String(secondaryEn?.name_en ?? '').trim());
    const nameEn = secondaryNameEn && secondaryNameEn !== row.name ? secondaryNameEn : null;
    const crowdinDescription = pickTextTranslation(row.description, crowdinViText.byText);
    const secondaryDescription = correctVi(String(secondaryVi?.description_vi ?? '').trim());
    const descriptionVi = crowdinDescription
      || (secondaryDescription && secondaryDescription !== row.description ? secondaryDescription : null)
      || pickTextTranslation(row.description, secondaryViText.byText);
    const descriptionViSource = crowdinDescription
      ? 'reuse-crowdin'
      : descriptionVi
        ? 'secondary'
        : null;
    const secondaryDescriptionEn = correctEn(String(secondaryEn?.description_en ?? '').trim());
    const descriptionEn = secondaryDescriptionEn && secondaryDescriptionEn !== row.description
      ? secondaryDescriptionEn
      : correctEn(pickTextTranslation(row.description, secondaryEnText.byText));
    return {
      key: `itemdb:${id}:${row.type}`,
      slug: itemSlug,
      path: `/items/${itemSlug}`,
      id: row.id,
      type: row.type,
      name: { zh: row.name || null, vi: nameVi, en: nameEn, key: null, viSource: nameViSource, enSource: nameEn ? 'secondary' : null },
      description: {
        zh: row.description || null,
        vi: descriptionVi,
        en: descriptionEn,
        key: null,
        viSource: descriptionViSource,
        enSource: descriptionEn ? 'secondary' : null
      },
      sourceMatches: exact.map((candidate) => ({
        table: candidate.sourceTable,
        id: candidate.sourceId,
        path: candidate.path,
        name: candidate.name,
        nameVi: candidate.names.vi,
        status: 'id+name'
      })),
      candidateMatches: candidates
        .filter((candidate) => !exact.includes(candidate))
        .map((candidate) => ({
          table: candidate.sourceTable,
          id: candidate.sourceId,
          path: candidate.path,
          name: candidate.name,
          nameVi: candidate.names.vi,
          status: 'id-only'
        })),
      provenance: {
        sourceFile: 'ZeroERA_Items_Original_zh-Hans.json',
        row: index,
        originalId: row.id,
        originalType: row.type
      },
      raw: row
    };
  });

  console.log('Building characters...');
  const characters = heroRows.map((hero) => {
    const name = localized(hero.Name, zhMap, viMap, enMap);
    const description = localized(hero.Description, zhMap, viMap, enMap);
    const story = localized(hero.Cstory, zhMap, viMap, enMap);
    const baseinfo = localized(hero.Baseinfo, zhMap, viMap, enMap);
    const cv = localized(hero.CV, zhMap, viMap, enMap);
    const cvLatin = cvPinyin(hero.CV, zhMap);
    const stars = heroStarRows
      .filter((row) => row.HeroID === hero.ID)
      .sort((a, b) => a.StarLevel - b.StarLevel);
    const skillEntries = [];
    for (const star of stars) {
      for (const field of ['SkillID1', 'SkillID2', 'SkillID3']) {
        const dataName = star[field];
        const skill = dataName ? skillByDataName.get(dataName) : null;
        if (!skill) continue;
        const ultimateMatch = String(dataName).match(/_Ultimate(?:_(\d+))?$/);
        const category = /_Attack_1$/.test(dataName)
          ? 'normal'
          : /_Attack_2$/.test(dataName)
            ? 'skill'
            : ultimateMatch
              ? ultimateMatch[1]
                ? 'resonance'
                : 'ultimate'
              : 'other';
        skillEntries.push({
          star: star.StarLevel,
          category,
          resonanceLevel: ultimateMatch ? Number(ultimateMatch[1] ?? 0) : null,
          skillId: skill.ID,
          skillPath: entityPath('skills', skill.ID),
          iconSrc: skillIconById.get(skill.ID) ?? null,
          dataName,
          name: localized(skill.Name, zhMap, viMap, enMap),
          description: localized(skill.Description, zhMap, viMap, enMap)
        });
    }
    }
    const uniqueSkills = new Map(skillEntries.map((item) => [item.skillId, item]));
    const levels = heroLevelRows.filter((row) => row.HeroID === hero.ID).sort((a, b) => a.Level - b.Level);
    const breaks = heroBreakRows
      .filter((row) => row.HeroID === hero.ID)
      .sort((a, b) => a.BreakLevel - b.BreakLevel)
      .map((row) => ({
        ...row,
        dialog: localized(row.Dialog, zhMap, viMap, enMap)
      }));
    const subcards = tidemarks
      .filter((card) => card.heroId === hero.ID)
      .map((card) => ({
        id: card.id,
        path: card.path,
        thumbSrc: card.assets?.subStaticSrc ?? null,
        name: card.name,
        rareLevel: card.rareLevel,
        levelRange: card.levelRange,
        counts: card.counts,
        sourceTable: 'SubCard'
      }));
    const topics = crewTopicRows
      .filter((row) => Array.isArray(row.Heroes) && row.Heroes.includes(hero.ID))
      .map((row) => ({ id: row.ID, title: localized(row.Title, zhMap, viMap, enMap) }));

    function scalingForSlot(slot) {
      const node = heroTalentRows.find((row) => row.HeroID === hero.ID && row.SkillSlot === slot && row.NodeType === 1);
      const scaling = node
        ? (talentLevelsByGroup.get(node.LevelGroup) || []).map((row) => ({
            level: row.Level,
            skillRateMil: row.SkillRateMil ?? null,
            skillRate2Mil: row.SkillRate2Mil ?? null
          }))
        : [];
      return {
        node: node ? { id: node.ID, levelGroup: node.LevelGroup, maxLevel: node.MaxLevel } : null,
        levels: scaling
      };
    }

    for (const entry of uniqueSkills.values()) {
      const slot = entry.category === 'normal' ? 1 : entry.category === 'skill' ? 2 : entry.category === 'ultimate' || entry.category === 'resonance' ? 3 : null;
      entry.scaling = slot ? scalingForSlot(slot) : { node: null, levels: [] };
    }

    const byCategory = (category) => [...uniqueSkills.values()].filter((entry) => entry.category === category);
    const resonance = stars
      .filter((star) => star.StarLevel >= 1 && star.StarLevel <= 5)
      .map((star) => {
        const dataName = star.SkillID3;
        const skill = dataName ? skillByDataName.get(dataName) : null;
        return {
          level: star.StarLevel,
          starId: star.ID,
          dataName: dataName || null,
          skillId: skill?.ID ?? null,
          path: skill ? entityPath('skills', skill.ID) : null,
          name: skill ? localized(skill.Name, zhMap, viMap, enMap) : null,
          description: skill ? localized(skill.Description, zhMap, viMap, enMap) : null,
          deductList: star.DeductList || [],
          scaling: skill ? scalingForSlot(3) : { node: null, levels: [] }
        };
      });
    const baseUltimate = byCategory('ultimate')[0] ?? null;
    const skillGroups = {
      normal: byCategory('normal')[0] ?? null,
      skill: byCategory('skill')[0] ?? null,
      ultimate: baseUltimate,
      resonance
    };
    const talentNodes = heroTalentRows
      .filter((row) => row.HeroID === hero.ID)
      .map((row) => ({
        ...row,
        name: localized(row.Name, zhMap, viMap, enMap),
        description: localized(row.Des, zhMap, viMap, enMap),
        levels: (talentLevelsByGroup.get(row.LevelGroup) || []).map((level) => ({
          level: level.Level,
          skillRateMil: level.SkillRateMil ?? null,
          skillRate2Mil: level.SkillRate2Mil ?? null
        }))
      }));
    const voices = voiceRows
      .filter((row) => row.HeroID === hero.ID)
      .map((row) => ({
        ...row,
        name: localized(row.VoiceName, zhMap, viMap, enMap),
        description: localized(row.VoiceDes, zhMap, viMap, enMap)
      }));

    const card = {
      kind: 'character',
      id: hero.ID,
      path: entityPath('characters', hero.ID),
      name,
      description,
      story,
      baseinfo,
      cv,
      cvPinyin: cvLatin,
      birthday: hero.Birthday || null,
      dataName: hero.DataName || null,
      rareLevel: hero.RareLevel ?? null,
      power: hero.Power ?? null,
      unitId: hero.UnitID ?? null,
      assets: splashForBase(splashBase(hero.DataName)),
      skillUnlocks: skillEntries,
      skills: [...uniqueSkills.values()],
      skillGroups,
      subcards,
      topics,
      levels,
      levelRange: levels.length ? { min: levels[0].Level, max: levels[levels.length - 1].Level } : null,
      breaks,
      breakRange: breaks.length ? { min: breaks[0].BreakLevel, max: breaks[breaks.length - 1].BreakLevel } : null,
      talents: talentNodes,
      voices,
      counts: {
        skills: uniqueSkills.size,
        subcards: subcards.length,
        levels: levels.length,
        voices: voices.length,
        talents: talentNodes.length,
        resonance: resonance.length
      },
      provenance: { sourceFile: 'ScarletTide-ZeroEra-GameTables.zip', sourceTable: 'Hero', originalId: hero.ID },
      raw: hero
    };
    return card;
  });

  console.log('Building skills...');
  const skillHeroes = new Map();
  for (const star of heroStarRows) {
    for (const field of ['SkillID1', 'SkillID2', 'SkillID3']) {
      const dataName = star[field];
      const skill = dataName ? skillByDataName.get(dataName) : null;
      if (!skill) continue;
      if (!skillHeroes.has(skill.ID)) skillHeroes.set(skill.ID, new Map());
      if (heroById.has(star.HeroID)) skillHeroes.get(skill.ID).set(star.HeroID, heroById.get(star.HeroID));
    }
  }
  const skills = skillRows.map((skill) => ({
    kind: 'skill',
    id: skill.ID,
    path: entityPath('skills', skill.ID),
    name: localized(skill.Name, zhMap, viMap, enMap),
    description: localized(skill.Description, zhMap, viMap, enMap),
    dataName: skill.DataName || null,
    type: skill.Type || null,
    cd: skill.CD ?? null,
    isUltimate: Boolean(skill.IsUltimate),
    icon: skill.Icon || null,
    icon2: skill.Icon2 || null,
    iconSrc: skillIconById.get(skill.ID) ?? null,
    heroes: [...(skillHeroes.get(skill.ID)?.values() || [])].map((hero) => ({
      id: hero.ID,
      path: entityPath('characters', hero.ID),
      name: heroName.get(hero.ID)
    })),
    provenance: { sourceFile: 'ScarletTide-ZeroEra-GameTables.zip', sourceTable: 'Skill', originalId: skill.ID },
    raw: skill
  }));

  console.log('Building equipment...');
  const suitById = new Map(equipSuitRows.map((row) => [row.ID, row]));
  const attrById = new Map(equipAttrRows.map((row) => [row.ID, row]));
  const equipment = equipRows.map((equip) => {
    const suit = suitById.get(equip.Suit) || null;
    return {
      kind: 'equipment',
      id: equip.ID,
      path: entityPath('equipment', equip.ID),
      name: localized(equip.StringID, zhMap, viMap, enMap),
      description: { zh: null, vi: null, en: null, key: null },
      icon: equip.Icon || null,
      rare: equip.Rare ?? null,
      star: equip.Star ?? null,
      position: equip.Position ?? null,
      group: equip.Group ?? null,
      maxLevel: equip.MaxLevel ?? null,
      mainAttrs: Array.isArray(equip.MainAttrs)
        ? equip.MainAttrs.map((id) => ({ id, raw: attrById.get(id) || null }))
        : [],
      suit: suit
        ? {
            id: suit.ID,
            name: localized(suit.Name, zhMap, viMap, enMap),
            icon: suit.Icon || null,
            attr2: suit.Attr2 || [],
            attr4: suit.Attr4 || [],
            raw: suit
          }
        : null,
      provenance: { sourceFile: 'ScarletTide-ZeroEra-GameTables.zip', sourceTable: 'Equip', originalId: equip.ID },
      raw: equip
    };
  });

  console.log('Building enemies...');
  const monsterSkillById = new Map(monsterSkillRows.map((row) => [row.ID, row]));
  const stagesByMonster = new Map();
  for (const stage of stageRows) {
    const previews = Array.isArray(stage.MonsterPreview) ? stage.MonsterPreview : [];
    for (const preview of previews) {
      const key = String(preview);
      if (!stagesByMonster.has(key)) stagesByMonster.set(key, []);
      stagesByMonster.get(key).push(stage);
    }
  }
  const dropById = new Map(dropRows.map((row) => [row.ID, row]));
  const unitById = new Map(unitRows.map((row) => [row.ID, row]));
  const enemies = monsterRows.map((monster) => {
    const levels = monsterLevelRows.filter((row) => row.MonsterID === monster.ID).sort((a, b) => a.Level - b.Level);
    const skillIds = Array.isArray(monster.Skills) ? monster.Skills : [];
    const monsterSkills = skillIds.map((id) => {
      const row = monsterSkillById.get(id);
      return row
        ? {
            id: row.ID,
            name: localized(row.Name, zhMap, viMap, enMap),
            description: localized(row.Des, zhMap, viMap, enMap),
            icon: row.Icon || null,
            raw: row
          }
        : { id, name: { zh: null, vi: null, en: null, key: null }, description: null, icon: null, raw: null };
    });
    const unit = unitById.get(monster.UnitID) || null;
    const combatSkillIds = [unit?.AttackSkill, unit?.Skill1, unit?.Skill2].filter((id) => id !== undefined && id !== null);
    const combatSkills = combatSkillIds.map((id) => {
      const row = skillById.get(id);
      return row
        ? {
            id: row.ID,
            resolved: true,
            path: entityPath('skills', row.ID),
            dataName: row.DataName || null,
            cd: row.CD ?? null,
            initCd: row.InitCD ?? null,
            type: row.Type || null,
            name: localized(row.Name, zhMap, viMap, enMap),
            description: localized(row.Description, zhMap, viMap, enMap),
            comment: row.Comment || null
          }
        : { id, resolved: false, path: null, dataName: null, cd: null, initCd: null, type: null, name: null, description: null, comment: null };
    });
    const growthRows = monsterGrowthRows
      .filter((row) => row.CurveID === monster.GrowthCurve)
      .sort((a, b) => a.Level - b.Level);
    const growth = growthRows.map((row) => ({
      level: row.Level,
      hp: row.AttrTypeHp ?? null,
      att: row.AttrTypeAtt ?? null,
      def: row.AttrTypeDef ?? null,
      criMil: row.AttrTypeCriMil ?? null,
      criDmgMil: row.AttrTypeCriDmgMil ?? null,
      criResMil: row.AttrTypeCriResMil ?? null,
      blockMil: row.AttrTypeBlockMil ?? null,
      hitMil: row.AttrTypeHitMil ?? null,
      evaMil: row.AttrTypeEvaMil ?? null
    }));
    const stages = stagesByMonster.get(String(monster.ID)) || [];
    const relatedDrops = [...new Set(stages.map((stage) => stage.DropID).filter((id) => dropById.has(id)))];
    return {
      kind: 'enemy',
      id: monster.ID,
      path: entityPath('enemies', monster.ID),
      name: localized(monster.Name, zhMap, viMap, enMap),
      description: localized(monster.Description, zhMap, viMap, enMap),
      dataName: monster.DataName || null,
      rating: monster.Rating ?? null,
      career: monster.Career ?? null,
      unitId: monster.UnitID ?? null,
      unit: unit
        ? {
            id: unit.ID,
            dataName: unit.DataName || null,
            comment: unit.Comment || null,
            battleRole: unit.BattleRole ?? null,
            damageType: unit.DamageType ?? null,
            occupation: unit.Occupation ?? null,
            position: unit.Position ?? null,
            searchRadius: unit.SearchRadius ?? null,
            moveSpeed: unit.MoveSpeed ?? null,
            physResist: unit.PhysResist ?? null,
            magicResist: unit.MagicResist ?? null,
            rank: unit.Rank ?? null,
            type: unit.Type ?? null,
            raw: unit
          }
        : null,
      growthCurve: monster.GrowthCurve ?? null,
      strongElement: monster.StrongElement ?? null,
      weakElement: monster.WeakElement ?? null,
      hpRate: monster.HpRate ?? null,
      atkRate: monster.AtkRate ?? null,
      defRate: monster.DefRate ?? null,
      icon: monster.MosterHeadIcon || null,
      skills: monsterSkills,
      combatSkills,
      growth,
      growthRange: growth.length ? { min: growth[0].level, max: growth[growth.length - 1].level } : null,
      levels,
      levelRange: levels.length ? { min: levels[0].Level, max: levels[levels.length - 1].Level } : null,
      stages: stages.map((stage) => ({
        id: stage.ID,
        stageIndex: stage.StageIndex || null,
        chapter: stage.Chapter ?? null,
        name: localized(stage.StageName, zhMap, viMap, enMap),
        path: entityPath('stages', stage.ID),
        dropId: stage.DropID ?? null
      })),
      drops: relatedDrops.map((id) => ({
        id,
        path: entityPath('drops', id),
        comment: dropById.get(id)?.Comment || null,
        pools: dropById.get(id)?.DropPoolIds?.length || 0
      })),
      counts: {
        levels: levels.length,
        skills: monsterSkills.length,
        combatSkills: combatSkills.length,
        growthLevels: growth.length,
        stages: stages.length,
        drops: relatedDrops.length
      },
      notes: stages.length ? [] : ['No direct Stage.MonsterPreview reference found for this monster ID.'],
      provenance: { sourceFile: 'ScarletTide-ZeroEra-GameTables.zip', sourceTable: 'Monster', originalId: monster.ID },
      raw: monster
    };
  });

  console.log('Building buffs, drops and recipes...');
  const buffs = buffRows.map((buff) => ({
    kind: 'buff',
    id: buff.ID,
    path: entityPath('buffs', buff.ID),
    name: localized(buff.Name, zhMap, viMap, enMap),
    description: localized(buff.Des, zhMap, viMap, enMap),
    effect: localized(buff.Effect, zhMap, viMap, enMap),
    cond: localized(buff.Cond, zhMap, viMap, enMap),
    dataName: buff.DataName || null,
    icon: buff.Icon || null,
    rareLevel: buff.RereLevel ?? null,
    provenance: { sourceFile: 'ScarletTide-ZeroEra-GameTables.zip', sourceTable: 'Buff', originalId: buff.ID },
    raw: buff
  }));

  const poolById = new Map(dropPoolRows.map((row) => [row.ID, row]));
  const itemByNumericId = new Map();
  for (const item of items) {
    if (!itemByNumericId.has(String(item.id))) itemByNumericId.set(String(item.id), []);
    itemByNumericId.get(String(item.id)).push(item);
  }
  const sourceByNumericId = sourceItemsById;

  function candidateRefs(id) {
    const key = String(id);
    const refs = [];
    for (const item of itemByNumericId.get(key) || []) {
      refs.push({ kind: 'itemdb', id: item.id, type: item.type, path: item.path, name: item.name.zh });
    }
    for (const item of sourceByNumericId.get(key) || []) {
      refs.push({ kind: 'source-item', table: item.sourceTable, id: item.sourceId, path: item.path, name: item.name });
    }
    return refs.slice(0, 6);
  }

  const stagesByDrop = new Map();
  for (const stage of stageRows) {
    if (stage.DropID === undefined || stage.DropID === null) continue;
    if (!stagesByDrop.has(stage.DropID)) stagesByDrop.set(stage.DropID, []);
    stagesByDrop.get(stage.DropID).push(stage);
  }

  const drops = dropRows.map((drop) => {
    const poolIds = Array.isArray(drop.DropPoolIds) ? drop.DropPoolIds : [];
    const pools = poolIds.map((id) => {
      const pool = poolById.get(id);
      return {
        id,
        found: Boolean(pool),
        comment: pool?.Comment || null,
        dropRate: pool?.DropRate ?? null,
        rewards: Array.isArray(pool?.RewardPools)
          ? pool.RewardPools.map((reward) => ({
              type: reward.Type ?? null,
              id: reward.ID ?? null,
              num: reward.Num ?? null,
              weight: reward.Weight ?? null,
              candidates: candidateRefs(reward.ID)
            }))
          : [],
        raw: pool || null
      };
    });
    return {
      kind: 'drop',
      id: drop.ID,
      path: entityPath('drops', drop.ID),
      comment: drop.Comment || null,
      pools,
      stages: (stagesByDrop.get(drop.ID) || []).map((stage) => ({
        id: stage.ID,
        stageIndex: stage.StageIndex || null,
        name: localized(stage.StageName, zhMap, viMap, enMap),
        path: entityPath('stages', stage.ID)
      })),
      counts: {
        pools: pools.length,
        rewards: pools.reduce((sum, pool) => sum + pool.rewards.length, 0),
        stages: (stagesByDrop.get(drop.ID) || []).length
      },
      provenance: { sourceFile: 'ScarletTide-ZeroEra-GameTables.zip', sourceTable: 'Drop', originalId: drop.ID },
      raw: drop
    };
  });

  const recipeEntities = recipeRows.map((recipe) => ({
    kind: 'recipe',
    id: recipe.ID,
    path: `/recipes/recipe-${recipe.ID}`,
    slug: `recipe-${recipe.ID}`,
    name: localized(recipe.StringID, zhMap, viMap, enMap),
    description: localized(recipe.DesStringID, zhMap, viMap, enMap),
    comment: recipe.Comment || null,
    icon: recipe.Icon || null,
    rareLevel: recipe.RareLevel ?? null,
    lifeSkillType: recipe.LifeSkillType ?? null,
    building: recipe.Building ?? null,
    timeCost: recipe.Timecost ?? null,
    coinCost: recipe.CoinCost ?? null,
    exp: recipe.Exp ?? null,
    rewards: Array.isArray(recipe.RewardList)
      ? recipe.RewardList.map((reward) => ({
          type: reward.Type ?? null,
          id: reward.ID ?? null,
          num: reward.Num ?? null,
          candidates: candidateRefs(reward.ID)
        }))
      : [],
    costs: Array.isArray(recipe.DeductList)
      ? recipe.DeductList.map((cost) => ({
          type: cost.Type ?? null,
          id: cost.ID ?? null,
          num: cost.Num ?? null,
          candidates: candidateRefs(cost.ID)
        }))
      : [],
    unlock: recipe.UnlockList || [],
    provenance: { sourceFile: 'ScarletTide-ZeroEra-GameTables.zip', sourceTable: 'Recipe', originalId: recipe.ID },
    raw: recipe
  }));

  const composeEntities = composeRows.map((compose) => {
    const target = candidateRefs(compose.ItemID);
    const targetItem = target[0] || null;
    return {
      kind: 'compose',
      id: compose.ID,
      path: `/recipes/compose-${compose.ID}`,
      slug: `compose-${compose.ID}`,
      name: {
        zh: targetItem?.name || compose.Comment || `ItemCompose #${compose.ID}`,
        vi: null,
        en: null,
        key: null
      },
      description: { zh: compose.Comment || null, vi: null, en: null, key: null },
      comment: compose.Comment || null,
      icon: null,
      rareLevel: null,
      category: compose.Category ?? null,
      mode: compose.Mode ?? null,
      itemId: compose.ItemID ?? null,
      targetCandidates: target,
      rewards: Array.isArray(compose.RewardList)
        ? compose.RewardList.map((reward) => ({
            type: reward.Type ?? null,
            id: reward.ID ?? null,
            num: reward.Num ?? null,
            candidates: candidateRefs(reward.ID)
          }))
        : [],
      deduct: Array.isArray(compose.DeductList)
        ? compose.DeductList.map((cost) => ({
            type: cost.Type ?? null,
            id: cost.ID ?? null,
            num: cost.Num ?? null,
            candidates: candidateRefs(cost.ID)
          }))
        : [],
      provenance: { sourceFile: 'ScarletTide-ZeroEra-GameTables.zip', sourceTable: 'ItemCompose', originalId: compose.ID },
      raw: compose
    };
  });

  const recipes = [...recipeEntities, ...composeEntities];

  console.log('Building stages...');
  const enemyById = new Map(enemies.map((enemy) => [String(enemy.id), enemy]));
  const chapterById = new Map(chapterRows.map((chapter) => [chapter.ID, chapter]));
  const stages = stageRows.map((stage) => {
    const previewIds = Array.isArray(stage.MonsterPreview) ? stage.MonsterPreview : [];
    const monsters = previewIds.map((previewId) => {
      const enemy = enemyById.get(String(previewId)) || null;
      return {
        rawId: previewId,
        resolved: Boolean(enemy),
        id: enemy?.id ?? null,
        path: enemy?.path ?? null,
        name: enemy?.name ?? null
      };
    });
    const rawDropIds = [...new Set([stage.DropID, stage.RepeatDropID, stage.FirstStar2DropID].filter((id) => id !== undefined && id !== null && id !== 0))];
    const dropsForStage = rawDropIds.map((id) => {
      const drop = dropById.get(id) || null;
      return {
        id,
        resolved: Boolean(drop),
        path: drop ? entityPath('drops', drop.ID) : null,
        comment: drop?.Comment || null
      };
    });
    const chapter = chapterById.get(stage.Chapter) || null;
    const unresolvedPreviews = monsters.filter((monster) => !monster.resolved).map((monster) => monster.rawId);
    return {
      kind: 'stage',
      id: stage.ID,
      path: `/stages/${stage.ID}`,
      name: localized(stage.StageName, zhMap, viMap, enMap),
      description: localized(stage.StageDescription, zhMap, viMap, enMap),
      stageIndex: stage.StageIndex || stage.Comment || null,
      comment: stage.Comment || null,
      chapter: chapter ? { id: chapter.ID, label: chapter.Comment || null, cg: chapter.ChapterCG ?? null } : stage.Chapter ? { id: stage.Chapter, label: null, cg: null } : null,
      stageType: stage.StageType ?? null,
      stageHard: stage.StageHard ?? null,
      commentLevel: stage.CommentLevel ?? null,
      mobStage: stage.MobStage ?? null,
      limitTime: stage.LimitTime ?? null,
      maxTime: stage.MaxTime ?? null,
      consumeType: stage.ConsumeType ?? null,
      consumeAmount: stage.ConsumeAmount ?? null,
      dropCoin: stage.DropCoin ?? null,
      playerExp: stage.PlayerEXP ?? null,
      rebornTime: stage.RebornTime ?? null,
      icon: stage.StageIcon || null,
      prefab: stage.StagePrefab || null,
      itemPreview: stage.ItemPreview || null,
      baseCond: stage.BaseCond || null,
      avgIds: [stage.Avg1, stage.Avg2].filter(Boolean),
      monsters,
      drops: dropsForStage,
      unlock: stage.UnlockList || [],
      counts: {
        monsters: monsters.filter((monster) => monster.resolved).length,
        unresolvedMonsters: unresolvedPreviews.length,
        drops: dropsForStage.filter((drop) => drop.resolved).length
      },
      notes: unresolvedPreviews.length
        ? [`Stage.MonsterPreview contains ${unresolvedPreviews.length} ID(s) with no matching Monster record: ${unresolvedPreviews.join(', ')}.`]
        : [],
      provenance: { sourceFile: 'ScarletTide-ZeroEra-GameTables.zip', sourceTable: 'Stage', originalId: stage.ID },
      raw: stage
    };
  });

  console.log('Building story archive...');
  const storyEntries = [];
  function heroRefs(ids) {
    return [...new Set(ids.filter((id) => heroById.has(id)))].map((id) => ({
      id,
      path: entityPath('characters', id),
      name: heroName.get(id)
    }));
  }
  const zhTextToKey = new Map();
  for (const [key, value] of zhMap) {
    const normalized = collapse(value);
    if (!normalized) continue;
    if (!zhTextToKey.has(normalized)) zhTextToKey.set(normalized, new Set());
    zhTextToKey.get(normalized).add(key);
  }
  function storyLocalized(keyOrText) {
    if (keyOrText === null || keyOrText === undefined || keyOrText === '') return null;
    if (typeof keyOrText !== 'string') {
      const zh = safeText(keyOrText);
      const { translations, translationSources } = genericTranslations(zh, zhMap, null);
      return {
        key: null,
        zh,
        vi: null,
        en: null,
        viSource: null,
        enSource: null,
        translations,
        translationSources
      };
    }
    if (zhMap.has(keyOrText)) return localized(keyOrText, zhMap, viMap, enMap);
    const matchingKeys = zhTextToKey.get(collapse(keyOrText));
    if (matchingKeys?.size === 1) {
      return localized([...matchingKeys][0], zhMap, viMap, enMap);
    }
    const vi = pickTextTranslation(keyOrText, crowdinViText.byText, secondaryViText.byText);
    const en = pickTextTranslation(keyOrText, secondaryEnText.byText);
    const { translations, translationSources } = genericTranslations(keyOrText, zhMap, null);
    if (vi) translations.vi = vi;
    if (en) translations.en = en;
    return {
      key: null,
      zh: keyOrText,
      vi,
      en,
      viSource: vi ? (crowdinViText.byText.has(collapse(keyOrText)) ? 'reuse-crowdin' : 'secondary') : null,
      enSource: en ? 'secondary' : null,
      translations,
      translationSources
    };
  }
  function localizeLine(line) {
    if (!line || typeof line !== 'object') return line;
    const textValue = line.textValue
      ?? (line.text && typeof line.text === 'object' ? line.text : storyLocalized(line.text));
    return { ...line, text: textValue?.zh ?? line.text ?? null, textValue };
  }
  function addStory(kind, row, index, data) {
    const storySlug = `${kind}-${row.ID}`;
    const titleValue = data.title && typeof data.title === 'object' ? data.title : storyLocalized(data.title) || null;
    const textValue = data.text && typeof data.text === 'object' ? data.text : storyLocalized(data.text) || null;
    storyEntries.push({
      kind,
      id: row.ID,
      slug: storySlug,
      path: `/story/${storySlug}`,
      title: titleValue?.zh || `${kind} #${row.ID}`,
      titleValue,
      subtitle: data.subtitle || null,
      text: textValue?.zh || null,
      textValue,
      lines: (data.lines || []).map(localizeLine),
      heroes: data.heroes || [],
      section: data.section || null,
      comment: row.Comment || null,
      provenance: { sourceFile: 'ScarletTide-ZeroEra-GameTables.zip', sourceTable: data.table, row: index, originalId: row.ID },
      raw: row
    });
  }

  for (let i = 0; i < avgRows.length; i += 1) {
    const row = avgRows[i];
    addStory('avg', row, i, {
      table: 'AvgConfig',
      title: storyLocalized(row.TitleKey),
      subtitle: row.FileName || null,
      text: storyLocalized(row.SummaryKey),
      section: 'Average / summary'
    });
  }
  for (let i = 0; i < chapterRows.length; i += 1) {
    const row = chapterRows[i];
    addStory('chapter', row, i, {
      table: 'ChapterSheet',
      title: row.Comment || `Chapter #${row.ID}`,
      subtitle: `Chapter ${row.ID}`,
      text: null,
      section: 'Chapters'
    });
  }
  const linesByTopic = new Map();
  for (const row of crewLineRows) {
    if (!linesByTopic.has(row.TopicId)) linesByTopic.set(row.TopicId, []);
    linesByTopic.get(row.TopicId).push(row);
  }
  const repliesByTopic = new Map();
  for (const row of crewReplyRows) {
    if (!repliesByTopic.has(row.TopicId)) repliesByTopic.set(row.TopicId, []);
    repliesByTopic.get(row.TopicId).push(row);
  }
  for (let i = 0; i < crewTopicRows.length; i += 1) {
    const row = crewTopicRows[i];
    const lines = (linesByTopic.get(row.ID) || []).map((line) => ({
      id: line.ID,
      heroId: line.HeroId,
      text: storyLocalized(line.Text),
      offset: line.Offset
    }));
    const replies = (repliesByTopic.get(row.ID) || []).map((reply) => ({
      id: reply.ID,
      heroes: [reply.Hero1, reply.Hero2].filter(Boolean),
      text: storyLocalized(reply.Text),
      reply1: storyLocalized(reply.Reply1),
      reply2: storyLocalized(reply.Reply2)
    }));
    addStory('crew-topic', row, i, {
      table: 'CrewTopic',
      title: storyLocalized(row.Title),
      subtitle: `Crew topic · ${row.Kind ?? ''}`,
      text: null,
      lines,
      heroes: heroRefs(Array.isArray(row.Heroes) ? row.Heroes : []),
      section: 'Crew conversations'
    });
  }
  for (let i = 0; i < crewLineRows.length; i += 1) {
    const row = crewLineRows[i];
    addStory('crew-line', row, i, {
      table: 'CrewLine',
      title: storyLocalized(row.Text),
      subtitle: `Topic ${row.TopicId}`,
      text: storyLocalized(row.Text),
      heroes: heroRefs([row.HeroId]),
      section: 'Crew conversations'
    });
  }
  for (let i = 0; i < crewReplyRows.length; i += 1) {
    const row = crewReplyRows[i];
    addStory('crew-reply', row, i, {
      table: 'CrewReply',
      title: storyLocalized(row.Text),
      subtitle: `Topic ${row.TopicId}`,
      text: storyLocalized(row.Text),
      lines: [
        { label: 'Reply 1', text: storyLocalized(row.Reply1) },
        { label: 'Reply 2', text: storyLocalized(row.Reply2) }
      ],
      heroes: heroRefs([row.Hero1, row.Hero2]),
      section: 'Crew conversations'
    });
  }
  for (let i = 0; i < hobbyRows.length; i += 1) {
    const row = hobbyRows[i];
    addStory('hobby', row, i, {
      table: 'HobbyDialogue',
      title: storyLocalized(Array.isArray(row.Text) ? row.Text[0] : row.Text),
      subtitle: `Hobby dialogue · ${row.Comment || ''}`,
      text: storyLocalized(Array.isArray(row.Text) ? row.Text.join('\n\n') : row.Text),
      section: 'Hobby dialogue'
    });
  }
  for (let i = 0; i < letterRows.length; i += 1) {
    const row = letterRows[i];
    addStory('letter', row, i, {
      table: 'LetterTemplate',
      title: `Letter #${row.ID}`,
      subtitle: `Day ${row.Day ?? '—'}`,
      text: storyLocalized(row.TextKey) || storyLocalized(row.Text) || null,
      heroes: heroRefs([row.HeroId]),
      section: 'Letters'
    });
  }
  for (let i = 0; i < momentRows.length; i += 1) {
    const row = momentRows[i];
    addStory('moment', row, i, {
      table: 'MomentPost',
      title: storyLocalized(row.Text),
      subtitle: `Moment · +${row.OffsetMinutes ?? 0} min`,
      text: storyLocalized(row.Text),
      heroes: heroRefs([row.HeroId]),
      section: 'Moments'
    });
  }
  for (let i = 0; i < touchRows.length; i += 1) {
    const row = touchRows[i];
    addStory('touch', row, i, {
      table: 'TouchLine',
      title: storyLocalized(row.Text),
      subtitle: row.ProfileKey || `Zone ${row.Zone ?? '—'}`,
      text: storyLocalized(row.Text),
      section: 'Touch lines'
    });
  }
  for (let i = 0; i < voiceRows.length; i += 1) {
    const row = voiceRows[i];
    addStory('voice', row, i, {
      table: 'Voice',
      title: storyLocalized(row.VoiceName),
      subtitle: row.FileName || null,
      text: storyLocalized(row.VoiceDes),
      heroes: heroRefs([row.HeroID]),
      section: 'Voices'
    });
  }
  for (let i = 0; i < npcVoiceRows.length; i += 1) {
    const row = npcVoiceRows[i];
    addStory('npc-voice', row, i, {
      table: 'NPCVoice',
      title: storyLocalized(row.VoiceName),
      subtitle: row.FileName || null,
      text: storyLocalized(row.VoiceDes),
      section: 'Voices'
    });
  }

  console.log('Building search index...');
  const searchDocs = [];
  function pushDoc(doc) {
    const text = [doc.title, doc.subtitle, doc.text, doc.aliases].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
    searchDocs.push({ ...doc, text: text.slice(0, 4000) });
  }
  for (const hero of characters) {
    pushDoc({
      key: `character:${hero.id}`,
      type: 'character',
      path: hero.path,
      title: hero.name.zh || `Hero #${hero.id}`,
      titleVi: hero.name.vi,
      titleEn: hero.name.en,
      subtitle: `Hero · ${hero.dataName || hero.id}`,
      text: [hero.name.zh, hero.name.vi, hero.name.en, hero.description.zh, hero.description.vi, hero.story.zh, hero.dataName].filter(Boolean).join(' · '),
      aliases: hero.dataName
    });
  }
  for (const tidemark of tidemarks) {
    pushDoc({
      key: `tidemark:${tidemark.id}`,
      type: 'tidemark',
      path: tidemark.path,
      title: tidemark.name.zh || `Tidemark #${tidemark.id}`,
      titleVi: tidemark.name.vi,
      titleEn: tidemark.name.en,
      subtitle: `SubCard · ${tidemark.dataName || tidemark.id}`,
      text: [
        tidemark.name.zh,
        tidemark.name.vi,
        tidemark.description.zh,
        tidemark.description.vi,
        tidemark.story.zh,
        tidemark.story.vi,
        tidemark.hero?.name?.zh,
        tidemark.hero?.name?.vi,
        tidemark.dataName
      ].filter(Boolean).join(' · '),
      aliases: tidemark.dataName
    });
  }
  for (const skill of skills) {    pushDoc({
      key: `skill:${skill.id}`,
      type: 'skill',
      path: skill.path,
      title: skill.name.zh || `Skill #${skill.id}`,
      titleVi: skill.name.vi,
      titleEn: skill.name.en,
      subtitle: `${skill.type || 'Skill'} · ${skill.dataName || skill.id}`,
      text: [skill.name.zh, skill.name.vi, skill.description.zh, skill.description.vi, skill.dataName, skill.type].filter(Boolean).join(' · '),
      aliases: skill.dataName
    });
  }
  for (const equip of equipment) {
    pushDoc({
      key: `equipment:${equip.id}`,
      type: 'equipment',
      path: equip.path,
      title: equip.name.zh || `Equipment #${equip.id}`,
      titleVi: equip.name.vi,
      titleEn: equip.name.en,
      subtitle: `Equipment · ${equip.icon || equip.id}`,
      text: [equip.name.zh, equip.name.vi, equip.suit?.name.zh, equip.suit?.name.vi, equip.icon].filter(Boolean).join(' · ')
    });
  }
  for (const item of items) {
    pushDoc({
      key: `item:${item.key}`,
      type: 'item',
      path: item.path,
      title: item.name.zh || `Item #${item.id}`,
      titleVi: item.name.vi,
      titleEn: null,
      subtitle: `${item.type} · ${item.id}`,
      text: [item.name.zh, item.name.vi, item.description.zh, item.type].filter(Boolean).join(' · ')
    });
  }
  for (const item of sourceItems) {
    pushDoc({
      key: `source-item:${item.key}`,
      type: 'source-item',
      path: item.path,
      title: item.name,
      titleVi: item.names.vi,
      titleEn: null,
      subtitle: `${item.sourceTable} · ${item.sourceId}`,
      text: [item.name, item.names.vi, item.description.zh, item.sourceTable, item.comment].filter(Boolean).join(' · ')
    });
  }
  for (const enemy of enemies) {
    pushDoc({
      key: `enemy:${enemy.id}`,
      type: 'enemy',
      path: enemy.path,
      title: enemy.name.zh || `Monster #${enemy.id}`,
      titleVi: enemy.name.vi,
      titleEn: null,
      subtitle: `Monster · ${enemy.dataName || enemy.id}`,
      text: [enemy.name.zh, enemy.name.vi, enemy.description.zh, enemy.description.vi, enemy.dataName].filter(Boolean).join(' · '),
      aliases: enemy.dataName
    });
  }
  for (const buff of buffs) {
    pushDoc({
      key: `buff:${buff.id}`,
      type: 'buff',
      path: buff.path,
      title: buff.name.zh || `Buff #${buff.id}`,
      titleVi: buff.name.vi,
      titleEn: null,
      subtitle: `Buff · ${buff.dataName || buff.id}`,
      text: [buff.name.zh, buff.name.vi, buff.description.zh, buff.description.vi, buff.effect.zh, buff.dataName].filter(Boolean).join(' · ')
    });
  }
  for (const drop of drops) {
    pushDoc({
      key: `drop:${drop.id}`,
      type: 'drop',
      path: drop.path,
      title: `Drop #${drop.id}`,
      titleVi: null,
      titleEn: null,
      subtitle: `${drop.counts.pools} pools · ${drop.counts.rewards} rewards`,
      text: [drop.comment, drop.counts.pools, drop.counts.rewards].filter(Boolean).join(' · ')
    });
  }
  for (const recipe of recipes) {
    pushDoc({
      key: `recipe:${recipe.kind}:${recipe.id}`,
      type: 'recipe',
      path: recipe.path,
      title: recipe.name.zh || `${recipe.kind} #${recipe.id}`,
      titleVi: recipe.name.vi,
      titleEn: null,
      subtitle: `${recipe.kind} · ${recipe.id}`,
      text: [recipe.name.zh, recipe.name.vi, recipe.description.zh, recipe.comment].filter(Boolean).join(' · ')
    });
  }
  for (const story of storyEntries) {
    pushDoc({
      key: `story:${story.kind}:${story.id}`,
      type: 'story',
      path: story.path,
      title: story.title,
      titleVi: story.titleValue?.vi,
      titleEn: story.titleValue?.en,
      subtitle: `${story.section || story.kind} · ${story.id}`,
      text: [
        story.title,
        story.titleValue?.vi,
        story.titleValue?.en,
        story.text,
        story.textValue?.vi,
        story.textValue?.en,
        story.comment,
        ...story.lines.flatMap((line) => [line.text, line.textValue?.vi, line.textValue?.en])
      ].filter(Boolean).join(' · ')
    });
  }

  const emptyTables = tableIndex.filter((table) => table.empty).map((table) => table.name);
  const meta = {
    generatedAt: new Date().toISOString(),
    generator: 'scripts/build-data.mjs',
    sourceVerification: verifiedSources,
    counts: {
      tables: tableIndex.length,
      tableRecords: totalRecords,
      characters: characters.length,
      tidemarks: tidemarks.length,
      skills: skills.length,
      equipment: equipment.length,
      items: items.length,
      sourceItems: sourceItems.length,
      enemies: enemies.length,
      buffs: buffs.length,
      drops: drops.length,
      recipes: recipes.length,
      recipesOnly: recipeEntities.length,
      compose: composeEntities.length,
      story: storyEntries.length,
      stages: stages.length,
      searchDocs: searchDocs.length,
      splashFiles: splashFiles.size
    },
    localization: {
      zhRawKeys: zhRawKeyCount,
      zhUniqueTrimmedKeys: new Set([...zhMap.keys()].map((key) => key.trim())).size,
      zhWhitespaceKeys: [...zhMap.keys()].filter((key) => key !== key.trim()).length,
      languageRegistry: {
        source: languageRegistry?.source ?? null,
        generatedAt: languageRegistry?.generatedAt ?? null,
        configuredTargetLanguages:
          languageRegistry?.project?.counts?.configuredTargetLanguages ?? localeSources.size,
        selectableTargetLanguages:
          languageRegistry?.project?.counts?.selectableTargetLanguages ?? localeSources.size
      },
      downloaded: Object.fromEntries(
        [...localeSources].map(([locale, entry]) => [locale, entry.stats])
      ),
      vi: {
        ...xliff.stats,
        usableKeys: viMap.size,
        translatedKeys: viMap.size,
        missingKeys: Math.max(0, zhMap.size - viMap.size),
        unmatchedKeys: Math.max(0, zhMap.size - xliff.stats.matchedKeys),
        crowdinUsableKeys: crowdinVi.size,
        secondaryTextKeys: secondaryViText.byText.size,
        secondaryAmbiguousTexts: secondaryViText.ambiguous.length,
        reuseCrowdinTexts: crowdinViText.byText.size,
        reuseCrowdinAmbiguousTexts: crowdinViText.ambiguous,
        sourceCounts: viSourceCounts,
        corrections: {
          total: [...viCorrectionCounts.values()].reduce((sum, count) => sum + count, 0),
          byPair: Object.fromEntries(viCorrectionCounts),
          rules: VI_CORRECTIONS
        },
        directItemTranslations: secondaryViByItem.size,
        enSourceCounts: Object.fromEntries(
          [...enSourceByKey.values()].reduce((entries, source) => {
            entries.set(source, (entries.get(source) ?? 0) + 1);
            return entries;
          }, new Map())
        )
      }
    },
    emptyTables,
    warnings: [
      `${viMap.size} of ${zhMap.size} TextMap keys have a Vietnamese value (Crowdin: ${viSourceCounts.crowdin ?? 0}, secondary: ${viSourceCounts.secondary ?? 0}, reused exact text: ${(viSourceCounts['reuse-crowdin'] ?? 0) + (viSourceCounts['reuse-secondary'] ?? 0) + (viSourceCounts['reuse-legacy'] ?? 0)}, legacy VI TextMap: ${viSourceCounts['legacy-dist-v30'] ?? 0}). Missing VI text falls back to Chinese and is marked.`,
      `${xliff.stats.contextKeys} XLIFF context keys not present in TextMap were quarantined.`,
      `${xliff.stats.conflicts} conflicting TextMap keys were excluded from VI import.`,
      `${zhMap.size - new Set([...zhMap.keys()].map((key) => key.trim())).size} TextMap keys collide after whitespace trimming.`,
      `${splashFiles.size} splash assets are resolved through data/assets/splash-registry.json (verified R2 originals, content-addressed); missing slots fall back to a placeholder.`,
      `${emptyTables.length} source tables are empty: ${emptyTables.join(', ')}.`
    ],
    modules: [
      { key: 'characters', label: 'Characters', count: characters.length, href: '/characters' },
      { key: 'tidemarks', label: 'Tidemarks', count: tidemarks.length, href: '/tide-scars' },
      { key: 'skills', label: 'Skills', count: skills.length, href: '/skills' },
      { key: 'equipment', label: 'Weapons / Equipment', count: equipment.length, href: '/equipment' },
      { key: 'items', label: 'Items / Materials', count: items.length + sourceItems.length, href: '/items' },
      { key: 'enemies', label: 'Enemies', count: enemies.length, href: '/enemies' },
      { key: 'buffs', label: 'Buffs / Effects', count: buffs.length, href: '/buffs' },
      { key: 'drops', label: 'Drops', count: drops.length, href: '/drops' },
      { key: 'recipes', label: 'Recipes', count: recipes.length, href: '/recipes' },
      { key: 'story', label: 'Story / Lore', count: storyEntries.length, href: '/story' },
      { key: 'search', label: 'Search', count: searchDocs.length, href: '/search' }
    ]
  };

  console.log('Writing normalized data...');
  const sizes = {};
  sizes['meta.json'] = writeJson('meta.json', meta);
  sizes['tables-index.json'] = writeJson('tables-index.json', tableIndex);
  sizes['characters.json'] = writeJson('characters.json', characters);
  sizes['tidemarks.json'] = writeJson('tidemarks.json', tidemarks);
  sizes['skills.json'] = writeJson('skills.json', skills);
  sizes['equipment.json'] = writeJson('equipment.json', equipment);
  sizes['items.json'] = writeJson('items.json', items);
  sizes['source-items.json'] = writeJson('source-items.json', sourceItems);
  sizes['enemies.json'] = writeJson('enemies.json', enemies);
  sizes['buffs.json'] = writeJson('buffs.json', buffs);
  sizes['drops.json'] = writeJson('drops.json', drops);
  sizes['recipes.json'] = writeJson('recipes.json', recipes);
  sizes['stages.json'] = writeJson('stages.json', stages);
  sizes['story.json'] = writeJson('story.json', storyEntries);
  sizes['search-index.json'] = writeJson('search-index.json', searchDocs);
  sizes['localization.json'] = writeJson('localization.json', {
    stats: meta.localization,
    vi: Object.fromEntries(viMap),
    viSources: Object.fromEntries(viSourceByKey),
    en: Object.fromEntries(enMap),
    enSources: Object.fromEntries(enSourceByKey),
    languages: {
      registry: languageRegistry
        ? {
            source: languageRegistry.source,
            generatedAt: languageRegistry.generatedAt,
            counts: languageRegistry.project?.counts ?? null,
            targets: (languageRegistry.project?.targetLanguages ?? []).map((entry) => ({
              crowdinId: entry.crowdinId,
              websiteLocale: entry.websiteLocale,
              nativeName: entry.nativeName,
              translationReady: entry.translationReady,
              selectable: entry.selectable
            }))
          }
        : null,
      downloaded: Object.fromEntries(
        [...localeSources].map(([locale, entry]) => [
          locale,
          { crowdinId: entry.crowdinId, stats: entry.stats }
        ])
      )
    },
    corrections: {
      total: [...viCorrectionCounts.values()].reduce((sum, count) => sum + count, 0),
      byPair: Object.fromEntries(viCorrectionCounts),
      rules: VI_CORRECTIONS
    },
    secondary: {
      viRows: secondaryViRows.length,
      enRows: secondaryEnRows.length,
      itemTranslations: secondaryViByItem.size,
      ambiguousViTexts: secondaryViText.ambiguous.length,
      ambiguousEnTexts: secondaryEnText.ambiguous.length
    }
  });

  console.log('\nBuild complete.');
  console.log(`Tables: ${meta.counts.tables} | records: ${meta.counts.tableRecords}`);
  console.log(`Characters: ${characters.length} | skills: ${skills.length} | equipment: ${equipment.length}`);
  console.log(`Item DB: ${items.length} | source items: ${sourceItems.length} | enemies: ${enemies.length}`);
  console.log(`Drops: ${drops.length} | recipes: ${recipes.length} | stages: ${stages.length} | story: ${storyEntries.length} | search: ${searchDocs.length}`);
  console.log(`VI usable keys: ${viMap.size}/${zhMap.size} (Crowdin: ${viSourceCounts.crowdin ?? 0}; secondary: ${viSourceCounts.secondary ?? 0}; reused: ${(viSourceCounts['reuse-crowdin'] ?? 0) + (viSourceCounts['reuse-legacy'] ?? 0)}; legacy: ${viSourceCounts['legacy-dist-v30'] ?? 0})`);
  console.log(`Wrote ${Object.keys(sizes).length} files to data/normalized (${(Object.values(sizes).reduce((a, b) => a + b, 0) / 1024 / 1024).toFixed(2)} MB).`);
}

main();
