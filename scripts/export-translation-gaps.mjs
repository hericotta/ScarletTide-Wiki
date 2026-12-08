import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const zh = JSON.parse(fs.readFileSync(path.join(root, 'data', 'source', 'StringCn_zh-Hans.textmap.json'), 'utf8'));
const localization = JSON.parse(fs.readFileSync(path.join(root, 'data', 'normalized', 'localization.json'), 'utf8'));
const legacy = JSON.parse(fs.readFileSync(path.join(root, 'data', 'secondary', 'legacy-dist-v30', 'StringVi_Master.json'), 'utf8'));

const collapse = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const vi = localization.vi ?? {};
const en = localization.en ?? {};
const viSources = localization.viSources ?? {};
const enSources = localization.enSources ?? {};

const legacyByText = new Map();
for (const [key, value] of Object.entries(legacy)) {
  const source = collapse(zh[key]);
  if (!source) continue;
  if (!legacyByText.has(source)) legacyByText.set(source, new Set());
  legacyByText.get(source).add(value);
}

const viGaps = Object.entries(zh)
  .filter(([key]) => !vi[key])
  .map(([key, source]) => ({
    key,
    zh: source,
    vi: null,
    viSource: null,
    en: en[key] ?? null,
    enSource: enSources[key] ?? null,
    legacyCandidates: [...(legacyByText.get(collapse(source)) ?? [])],
    reason: legacyByText.has(collapse(source))
      ? 'Multiple legacy VI candidates; needs an editorial decision.'
      : 'No verified Vietnamese source found.'
  }));

const enGaps = Object.entries(zh)
  .filter(([key]) => !en[key])
  .map(([key, source]) => ({
    key,
    zh: source,
    en: null,
    enSource: null,
    vi: vi[key] ?? null,
    viSource: viSources[key] ?? null,
    reason: 'No official English localization; only Hero.NameEng and secondary item fields exist.'
  }));

const output = {
  generatedAt: new Date().toISOString(),
  project: 'ScarletTide-Wiki',
  source: 'data/source/StringCn_zh-Hans.textmap.json',
  summary: {
    zhKeys: Object.keys(zh).length,
    viResolved: Object.keys(vi).length,
    viGaps: viGaps.length,
    enResolved: Object.keys(en).length,
    enGaps: enGaps.length
  },
  policy: 'No machine translation. Terms follow the existing game translations. Unresolved entries require human review.',
  viGaps,
  enGaps
};

const target = process.argv[2] || '/sdcard/Download/ScarletTide_Translation_Gaps_2026-12-07.json';
fs.writeFileSync(target, `${JSON.stringify(output, null, 2)}\n`);
console.log(`Wrote ${target}`);
console.log(`VI: ${output.summary.viResolved}/${output.summary.zhKeys} resolved, ${output.summary.viGaps} gaps`);
console.log(`EN: ${output.summary.enResolved}/${output.summary.zhKeys} resolved, ${output.summary.enGaps} gaps`);
