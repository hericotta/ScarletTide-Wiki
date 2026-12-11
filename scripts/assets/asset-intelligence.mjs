#!/usr/bin/env node
/**
 * Asset intelligence audit for ZeroERA: inventories the verified R2 staging
 * copy and the legacy static tree, maps staged files to game entities using
 * data-backed identifiers (never filename similarity alone), and writes the
 * six required reports. Read-only: it copies nothing into static/ and deletes
 * nothing.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, sha256, mimeType, imageMetadata, readJson } from './lib.mjs';

const STAGING = process.env.ZEROERA_R2_STAGING ||
  path.join(process.env.HOME || '', '.zeroera-worktrees/r2-import-pr62/.runtime/r2-import-staging');
const OUT = path.join(ROOT, 'data', 'assets');
const STATIC = path.join(ROOT, 'static');
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.svg', '.ico']);

function walk(dir, files = []) {
  if (!fs.existsSync(dir)) return files;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}
function readData(name) {
  try { return readJson(path.join(ROOT, 'data', 'normalized', name)); } catch { return []; }
}
function meta(file) {
  const buffer = fs.readFileSync(file);
  const ext = path.extname(file).toLowerCase();
  let width = null, height = null;
  try {
    const info = imageMetadata(buffer, ext);
    width = info?.width ?? null;
    height = info?.height ?? null;
  } catch { /* unsupported metadata */ }
  return { ext, size: buffer.length, sha256: sha256(buffer), width, height, mime: mimeType(ext) };
}
function sourceTexts() {
  const files = [
    ...walk(path.join(ROOT, 'src')).filter((f) => /\.(svelte|ts|js|css|json)$/.test(f)),
    ...walk(path.join(ROOT, 'data', 'normalized')).filter((f) => f.endsWith('.json'))
  ];
  return files.map((file) => ({ file: path.relative(ROOT, file), text: fs.readFileSync(file, 'utf8') }));
}
function refCount(texts, needle) {
  let count = 0;
  for (const { text } of texts) count += text.split(needle).length - 1;
  return count;
}

const characters = readData('characters.json');
const tidemarks = readData('tidemarks.json');
const skills = readData('skills.json');
const equipment = readData('equipment.json');
const items = readData('items.json');
const enemies = readData('enemies.json');

const byBase = (list) => new Map(list.filter((e) => e.assets?.base).map((e) => [String(e.assets.base).toLowerCase(), e]));
const charByBase = byBase(characters);
const tideByBase = byBase(tidemarks);
const skillByName = new Map(skills.filter((s) => s.dataName).map((s) => [String(s.dataName).toLowerCase(), s]));
const equipByIcon = new Map(equipment.filter((e) => e.icon).map((e) => [String(e.icon).toLowerCase(), e]));
const itemByKey = new Map(items.map((i) => [String(i.key || i.id).toLowerCase(), i]));
const enemyByIcon = new Map(enemies.filter((e) => e.icon).map((e) => [String(e.icon).toLowerCase(), e]));
const enemyByName = new Map(enemies.filter((e) => e.dataName).map((e) => [String(e.dataName).toLowerCase(), e]));

const ROLE_BY_DIR = {
  'characters/dynamic_splashart': 'character-dynamic-splash',
  'characters/static_splashart': 'character-static-splash',
  'characters/icon': 'character-portrait',
  'tidemarks/dynamic_splashart_tm': 'tidemark-dynamic-splash',
  'tidemarks/static_splashart_tm': 'tidemark-static-splash',
  'skills/basic_attack': 'skill-basic-attack',
  'skills/skill': 'skill-skill',
  'skills/ultimate': 'skill-ultimate',
  equipments: 'equipment-icon',
  items: 'item-icon',
  enemies: 'enemy-icon',
  resonances: 'resonance-icon',
  test: 'test-excluded'
};
const CATEGORY_BY_ROLE = {
  'character-dynamic-splash': 'Character dynamic art',
  'character-static-splash': 'Character splash art',
  'character-portrait': 'Character portrait',
  'tidemark-dynamic-splash': 'Tidemark splash art',
  'tidemark-static-splash': 'Tidemark splash art',
  'skill-basic-attack': 'Basic attack',
  'skill-skill': 'Skill',
  'skill-ultimate': 'Ultimate',
  'equipment-icon': 'UI',
  'item-icon': 'UI',
  'enemy-icon': 'Character splash art',
  'resonance-icon': 'UI',
  'test-excluded': 'Unknown'
};

function stripKnownSuffix(stem) {
  return stem.replace(/_(idle|FullArt-T|assembled)$/i, '').replace(/-T$/i, '');
}

function match(staged) {
  const rel = staged.rel;
  const segments = rel.split('/');
  const dir = segments.length > 2 ? segments.slice(0, 2).join('/') : segments[0];
  const role = ROLE_BY_DIR[dir] || 'unknown';
  const stem = stripKnownSuffix(path.basename(rel, path.extname(rel)));
  const lower = stem.toLowerCase();
  const base = { entityId: null, entityType: null, assetRole: role, confidence: 'none', status: 'unresolved', evidence: '' };

  if (role === 'test-excluded') {
    return { ...base, status: 'excluded', evidence: 'under test/ - purpose undetermined; excluded from the main UI' };
  }
  if (role.startsWith('character-')) {
    const hit = charByBase.get(lower);
    if (hit) return { ...base, entityId: hit.id, entityType: 'character', confidence: 'high', status: 'matched', evidence: `characters.assets.base == "${hit.assets.base}"` };
    const loose = characters.find((c) => c.assets?.base && (c.assets.base.toLowerCase().startsWith(lower) || lower.startsWith(c.assets.base.toLowerCase())));
    if (loose) return { ...base, entityId: loose.id, entityType: 'character', confidence: 'medium', status: 'matched', evidence: `partial base match "${loose.assets.base}" ~ "${stem}"` };
    return base;
  }
  if (role.startsWith('tidemark-')) {
    const hit = tideByBase.get(lower);
    if (hit) return { ...base, entityId: hit.id, entityType: 'tidemark', confidence: 'high', status: 'matched', evidence: `tidemarks.assets.base == "${hit.assets.base}"` };
    const loose = tidemarks.find((c) => c.assets?.base && (c.assets.base.toLowerCase().startsWith(lower) || lower.startsWith(c.assets.base.toLowerCase())));
    if (loose) return { ...base, entityId: loose.id, entityType: 'tidemark', confidence: 'medium', status: 'matched', evidence: `partial base match "${loose.assets.base}" ~ "${stem}"` };
    return base;
  }
  if (role.startsWith('skill-')) {
    const token = path.basename(rel).match(/^\d+_(.+?)__/)?.[1] ?? stem;
    const hit = skillByName.get(token.toLowerCase());
    if (hit) return { ...base, entityId: hit.id, entityType: 'skill', confidence: 'high', status: 'matched', evidence: `skills.dataName == "${hit.dataName}" (file token "${token}")` };
    const loose = skills.find((s) => s.dataName && (s.dataName.toLowerCase().includes(token.toLowerCase()) || String(s.icon || '').toLowerCase().includes(token.toLowerCase())));
    if (loose) return { ...base, entityId: loose.id, entityType: 'skill', confidence: 'medium', status: 'matched', evidence: `icon/dataName contains token "${token}"` };
    return base;
  }
  if (role === 'equipment-icon') {
    const hit = equipByIcon.get(lower);
    if (hit) return { ...base, entityId: hit.id, entityType: 'equipment', confidence: 'high', status: 'matched', evidence: `equipment.icon == "${hit.icon}"` };
    return base;
  }
  if (role === 'item-icon') {
    const hit = itemByKey.get(lower);
    if (hit) return { ...base, entityId: hit.id, entityType: 'item', confidence: 'high', status: 'matched', evidence: `items.key == "${hit.key}"` };
    return base;
  }
  if (role === 'enemy-icon') {
    const hit = enemyByIcon.get(lower) || enemyByName.get(lower);
    if (hit) return { ...base, entityId: hit.id, entityType: 'enemy', confidence: 'high', status: 'matched', evidence: `enemies.icon/dataName == "${stem}"` };
    return base;
  }
  return base;
}

const texts = sourceTexts();

// --- New R2 assets ---------------------------------------------------------
const staged = walk(STAGING).map((file) => {
  const rel = path.relative(STAGING, file).split(path.sep).join('/');
  return { rel, file };
});
const newAssets = staged.map(({ rel, file }) => {
  const info = meta(file);
  const matchResult = match({ rel });
  const category = CATEGORY_BY_ROLE[matchResult.assetRole] || 'Unknown';
  const targetPath = matchResult.status === 'matched'
    ? `static/assets/${matchResult.entityType}s/${matchResult.entityId}/${matchResult.assetRole}-${info.sha256.slice(0, 8)}${info.ext}`
    : null;
  return {
    sourcePath: rel,
    stagingRoot: STAGING.replace(process.env.HOME || '', '~'),
    fileName: path.basename(rel),
    format: info.ext.replace('.', ''),
    mimeType: info.mime,
    size: info.size,
    width: info.width,
    height: info.height,
    aspectRatio: info.width && info.height ? Math.round((info.width / info.height) * 1000) / 1000 : null,
    sha256: info.sha256,
    category,
    ...matchResult,
    targetPath,
    referenceCount: refCount(texts, path.basename(rel))
  };
});
const duplicateGroups = Object.values(newAssets.reduce((acc, asset) => ((acc[asset.sha256] ||= []).push(asset.sourcePath), acc), {})).filter((g) => g.length > 1);

// --- Legacy static assets --------------------------------------------------
const legacy = walk(STATIC).filter((file) => IMAGE_EXT.has(path.extname(file).toLowerCase())).map((file) => {
  const rel = path.relative(ROOT, file);
  const info = meta(file);
  const references = refCount(texts, path.basename(file));
  return { path: rel, fileName: path.basename(file), format: info.ext.replace('.', ''), mimeType: info.mime, size: info.size, width: info.width, height: info.height, sha256: info.sha256, referenceCount: references, status: references > 0 ? 'active' : 'unused' };
});

// --- Validation: broken static references ----------------------------------
const broken = [];
const seen = new Set();
for (const { file, text } of texts) {
  for (const m of text.matchAll(/["'`](\/(?:assets|placeholders)\/[^"'`\s]+)["'`]/g)) {
    const ref = m[1];
    if (seen.has(ref)) continue;
    seen.add(ref);
    if (!fs.existsSync(path.join(STATIC, ref))) broken.push({ reference: ref, firstSeenIn: file });
  }
}
const duplicatesLegacy = legacy.filter((a) => legacy.filter((b) => b.sha256 === a.sha256).length > 1);

const mapping = newAssets
  .filter((a) => a.status === 'matched')
  .map((a) => ({ entityId: a.entityId, entityType: a.entityType, assetRole: a.assetRole, sourcePath: a.sourcePath, targetPath: a.targetPath, format: a.format, width: a.width, height: a.height, sha256: a.sha256, confidence: a.confidence, status: 'verified-mapping', evidence: a.evidence, deployed: false }));

const writeJson = (name, value) => fs.writeFileSync(path.join(OUT, name), JSON.stringify(value, null, 2) + '\n');
writeJson('new-asset-inventory.json', { schemaVersion: 1, generatedAt: new Date().toISOString(), stagingRoot: newAssets[0]?.stagingRoot, totalFiles: newAssets.length, totalBytes: newAssets.reduce((s, a) => s + a.size, 0), duplicateContentGroups: duplicateGroups, assets: newAssets });
writeJson('legacy-asset-inventory.json', { schemaVersion: 1, generatedAt: new Date().toISOString(), totalFiles: legacy.length, totalBytes: legacy.reduce((s, a) => s + a.size, 0), active: legacy.filter((a) => a.status === 'active').length, unused: legacy.filter((a) => a.status === 'unused').length, assets: legacy });
writeJson('asset-mapping.json', { schemaVersion: 1, generatedAt: new Date().toISOString(), policy: 'Only data-backed matches are recorded. No record is marked production until reviewed and browser-verified.', matched: mapping.length, unresolved: newAssets.filter((a) => a.status === 'unresolved').length, excluded: newAssets.filter((a) => a.status === 'excluded').length, records: mapping });
writeJson('asset-deployment-report.json', { schemaVersion: 1, generatedAt: new Date().toISOString(), status: 'NOT EXECUTED', reason: 'Deployment requires approved mapping review and browser verification; no asset was copied into static/ in this audit.', deployed: 0, pending: mapping.length, notes: ['Source staging copies are untouched.', 'No legacy asset was deleted.'] });
writeJson('legacy-cleanup-report.json', { schemaVersion: 1, generatedAt: new Date().toISOString(), status: 'NOT EXECUTED', reason: 'Cleanup is gated on deployment + production verification + rollback window; none has happened.', legacyAssetsBeforeMigration: legacy.length, legacyAssetsRemoved: 0, legacyAssetsRemaining: legacy.length, deletionManifest: [], protected: ['R2 staging originals', 'backups', 'non-image files', 'placeholders still referenced'] });
writeJson('asset-validation-report.json', { schemaVersion: 1, generatedAt: new Date().toISOString(), brokenStaticReferences: broken, duplicateLegacyContentGroups: [...new Set(duplicatesLegacy.map((a) => a.sha256))].length, build: 'NOT RUN in this audit step', automatedTests: 'NOT RUN in this audit step', uiVerification: 'NOT TESTED' });

console.log(JSON.stringify({
  newAssets: newAssets.length,
  newBytes: newAssets.reduce((s, a) => s + a.size, 0),
  matched: mapping.length,
  unresolved: newAssets.filter((a) => a.status === 'unresolved').length,
  excluded: newAssets.filter((a) => a.status === 'excluded').length,
  highConfidence: mapping.filter((m) => m.confidence === 'high').length,
  mediumConfidence: mapping.filter((m) => m.confidence === 'medium').length,
  duplicateContentGroups: duplicateGroups.length,
  legacyAssets: legacy.length,
  legacyActive: legacy.filter((a) => a.status === 'active').length,
  legacyUnused: legacy.filter((a) => a.status === 'unused').length,
  brokenStaticReferences: broken.length,
  byEntityType: mapping.reduce((acc, m) => ((acc[m.entityType] = (acc[m.entityType] || 0) + 1), acc), {})
}, null, 2));
