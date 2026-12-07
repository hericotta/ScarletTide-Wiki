#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.resolve(process.env.DATA_DIR ?? path.join(process.cwd(), 'data', 'normalized'));
const strict = process.argv.includes('--strict');

function readJson(name) {
  const file = path.join(DATA_DIR, name);
  if (!fs.existsSync(file)) {
    console.error(`Missing ${file}. Run data:build or set DATA_DIR.`);
    process.exit(2);
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const characters = readJson('characters.json');
const localization = readJson('localization.json');
const viKeys = new Set(Object.keys(localization.vi ?? {}));
const enKeys = new Set(Object.keys(localization.en ?? {}));

const issues = [];
const skillIds = new Map();
let skills = 0;
let levelRows = 0;
let missingMultipliers = 0;
let levelDescriptionRows = 0;

function add(severity, code, message, details = {}) {
  issues.push({ severity, code, message, ...details });
}

function checkSkill(owner, group, skill) {
  if (!skill) return;
  skills += 1;
  const label = `${owner} ${group}`;
  if (!skill.description?.text && !skill.description?.key) {
    add('error', 'MISSING_SKILL_DESCRIPTION', `${label} has no description`);
  }
  const key = skill.description?.key;
  if (key) {
    if (!viKeys.has(key)) add('warning', 'MISSING_VI_DESCRIPTION', `${label} key has no VI translation`, { key });
    if (!enKeys.has(key)) add('warning', 'MISSING_EN_DESCRIPTION', `${label} key has no EN translation`, { key });
  }
  if (skill.skillId !== undefined && skill.skillId !== null) {
    const previous = skillIds.get(String(skill.skillId));
    if (previous && previous !== skill.dataName) {
      add('error', 'DUPLICATE_SKILL_ID', `${label} reuses skill ID with a different data name`, {
        skillId: skill.skillId,
        previous,
        current: skill.dataName
      });
    } else {
      skillIds.set(String(skill.skillId), skill.dataName ?? '');
    }
  }

  const levels = skill.scaling?.levels ?? [];
  const seenLevels = new Set();
  for (const row of levels) {
    levelRows += 1;
    if (!Number.isInteger(row.level) || row.level < 1) {
      add('error', 'INVALID_LEVEL_MAPPING', `${label} has an invalid scaling level`, { level: row.level });
    } else if (seenLevels.has(row.level)) {
      add('error', 'DUPLICATE_LEVEL_MAPPING', `${label} has duplicate scaling level ${row.level}`);
    } else {
      seenLevels.add(row.level);
    }
    if (row.skillRateMil === null || row.skillRateMil === undefined) {
      if (row.skillRate2Mil === null || row.skillRate2Mil === undefined) {
        missingMultipliers += 1;
        add('warning', 'MISSING_MULTIPLIER', `${label} level ${row.level} has no multiplier`);
      }
    }
    if (['description', 'desc', 'des', 'text'].some((field) => typeof row[field] === 'string' && row[field].trim())) {
      levelDescriptionRows += 1;
    }
  }
  if (levels.length > 0) {
    const expected = Array.from({ length: levels.length }, (_, index) => index + 1);
    for (const level of expected) {
      if (!seenLevels.has(level)) {
        add('warning', 'LEVEL_GAP', `${label} is missing scaling level ${level}`);
      }
    }
  }
}

for (const character of characters) {
  const owner = character.name?.vi ?? character.name?.en ?? character.name?.zh ?? `Hero ${character.id}`;
  for (const group of ['normal', 'skill', 'ultimate']) {
    checkSkill(owner, group, character.skillGroups?.[group]);
  }
  for (const resonance of character.skillGroups?.resonance ?? []) {
    if (resonance.skillId) {
      checkSkill(owner, `resonance-${resonance.level}`, {
        ...resonance,
        skillId: resonance.skillId
      });
    }
  }
}

const errors = issues.filter((item) => item.severity === 'error').length;
const warnings = issues.filter((item) => item.severity === 'warning').length;
const summary = {
  characters: characters.length,
  skills,
  levelRows,
  levelDescriptionRows,
  levelDescriptionsUnavailable: levelRows > 0 && levelDescriptionRows === 0,
  missingMultipliers,
  errors,
  warnings,
  byCode: issues.reduce((counts, item) => {
    counts[item.code] = (counts[item.code] ?? 0) + 1;
    return counts;
  }, {})
};
console.log(JSON.stringify(summary));
for (const item of issues.slice(0, 60)) {
  console.log(`${item.severity} ${item.code}: ${item.message}${item.key ? ` (${item.key})` : ''}`);
}
process.exitCode = strict && errors > 0 ? 1 : 0;
