#!/usr/bin/env node
/**
 * R2 original-art restoration pipeline for ZeroERA splash art.
 *
 * Subcommands:
 *   audit    Classify the website splash copies against the verified R2 staging
 *            originals (ORIGINAL / DOWNGRADED / DUPLICATE / UNUSED / UNKNOWN)
 *            and map every staged asset to a game entity using data-backed
 *            identifiers. Writes data/assets/downgraded-assets-audit.json and
 *            data/assets/asset-mapping.json.
 *   deploy   Copy the verified originals into content-stable paths under
 *            static/assets/<entityType>/<entityId>/, build the local splash and
 *            skill-icon registries consumed by build-data, and write
 *            data/assets/asset-deployment-report.json plus the legacy deletion
 *            manifest. Never writes to the staging directory.
 *   validate Verify the deployed tree against the registries, re-check the
 *            staging originals are untouched, scan for broken references and
 *            write data/assets/asset-validation-report.json.
 *   cleanup  Re-check the legacy deletion gates; with --delete and
 *            --confirm-tests-passed it removes only verified legacy images.
 *
 * The staging directory is read-only for every subcommand. No R2 API call is
 * made: this pipeline only works with the already downloaded staging copy.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, imageMetadata, readJson, sha256, writeJson } from './lib.mjs';

const STAGING =
  process.env.ZEROERA_R2_STAGING ||
  path.join(process.env.HOME || '', '.zeroera-worktrees/r2-import-pr62/.runtime/r2-import-staging');
const ASSETS_DIR = path.join(ROOT, 'data', 'assets');
const STATIC_DIR = path.join(ROOT, 'static');
const SPLASH_DIR = path.join(STATIC_DIR, 'assets', 'splash');
const SPLASH_REGISTRY_PATH = path.join(ASSETS_DIR, 'splash-registry.json');
const SKILL_REGISTRY_PATH = path.join(ASSETS_DIR, 'skill-icon-registry.json');
const AUDIT_PATH = path.join(ASSETS_DIR, 'downgraded-assets-audit.json');
const MAPPING_PATH = path.join(ASSETS_DIR, 'asset-mapping.json');
const DEPLOYMENT_PATH = path.join(ASSETS_DIR, 'asset-deployment-report.json');
const DELETION_PATH = path.join(ASSETS_DIR, 'legacy-image-deletion-manifest.json');
const VALIDATION_PATH = path.join(ASSETS_DIR, 'asset-validation-report.json');

const FILE_TABLES = 'data/source/game-tables/ScarletTide-ZeroEra-GameTables';
const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.avif', '.bmp', '.tif', '.tiff']);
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

const command = process.argv[2] || 'audit';
const flags = new Set(process.argv.slice(3).filter((arg) => arg.startsWith('--')));

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function homePath(file) {
  const home = process.env.HOME || '';
  return home && file.startsWith(home) ? `~${file.slice(home.length)}` : file;
}

function projectPath(file) {
  return path.relative(ROOT, file).split(path.sep).join('/');
}

function publicPath(file) {
  return `/${path.relative(STATIC_DIR, file).split(path.sep).join('/')}`;
}

function meta(file) {
  const buffer = fs.readFileSync(file);
  const ext = path.extname(file).toLowerCase();
  let info = { format: ext.replace('.', '').toUpperCase(), width: null, height: null, frames: null };
  try {
    info = imageMetadata(buffer, ext) ?? info;
  } catch {
    /* keep extension-based fallback */
  }
  return {
    ext,
    format: info.format,
    width: info.width ?? null,
    height: info.height ?? null,
    frames: info.frames ?? null,
    bytes: buffer.length,
    sha256: sha256(buffer)
  };
}

function aspectRatio(item) {
  return item.width && item.height ? item.width / item.height : null;
}

function ratioDelta(a, b) {
  if (!a || !b) return null;
  return Math.abs(a - b) / Math.max(a, b);
}

function readArray(file) {
  const value = readJson(file);
  if (Array.isArray(value)) return value;
  for (const key of ['characters', 'tidemarks', 'skills', 'items']) {
    if (Array.isArray(value[key])) return value[key];
  }
  return [];
}

function loadEntities() {
  const normalized = path.join(ROOT, 'data', 'normalized');
  if (!fs.existsSync(path.join(normalized, 'characters.json'))) {
    throw new Error('data/normalized is missing - run `npm run data:build` before the asset pipeline');
  }
  const subCardFile = path.join(ROOT, FILE_TABLES, 'SubCard.json');
  return {
    characters: readArray(path.join(normalized, 'characters.json')),
    tidemarks: readArray(path.join(normalized, 'tidemarks.json')),
    skills: readArray(path.join(normalized, 'skills.json')),
    subCards: fs.existsSync(subCardFile) ? readJson(subCardFile) : []
  };
}

function stripArtSuffix(name) {
  return name
    .replace(/\.(png|jpe?g|webp|gif|svg|avif|bmp|tiff?)$/i, '')
    .replace(/_(idle|FullArt-T|assembled)$/i, '')
    .replace(/-T$/i, '');
}

function roleFor(rel) {
  const segments = rel.split('/');
  const dir = segments.length > 2 ? segments.slice(0, 2).join('/') : segments[0];
  return ROLE_BY_DIR[dir] ?? (segments[0] === 'test' ? 'test-excluded' : 'unknown');
}

function matchStaged(rel, entities) {
  const assetRole = roleFor(rel);
  const stem = stripArtSuffix(path.basename(rel));
  const baseMatch = { entityId: null, entityType: null, entityName: null, assetRole, confidence: 'none', status: 'unresolved', evidence: '' };
  if (assetRole === 'test-excluded') {
    return { ...baseMatch, status: 'excluded', evidence: 'under test/ - a test fixture with no game entity' };
  }
  if (assetRole.startsWith('character-')) {
    const hit = entities.characters.find((row) => String(row.assets?.base || '').toLowerCase() === stem.toLowerCase());
    if (hit) {
      return {
        ...baseMatch,
        entityId: hit.id,
        entityType: 'character',
        entityName: typeof hit.name === 'string' ? hit.name : hit.name?.en ?? null,
        confidence: 'high',
        status: 'matched',
        evidence: `characters.assets.base == "${hit.assets.base}"`
      };
    }
    return baseMatch;
  }
  if (assetRole.startsWith('tidemark-')) {
    const base = stem.replace(/Sub1$/i, '');
    const hit = entities.tidemarks.find((row) => String(row.assets?.base || '').toLowerCase() === base.toLowerCase());
    if (hit) {
      const subCard = entities.subCards.find((row) => row.ID === hit.id) ?? null;
      return {
        ...baseMatch,
        entityId: hit.id,
        entityType: 'tidemark',
        entityName: typeof hit.name === 'string' ? hit.name : hit.name?.en ?? null,
        confidence: 'high',
        status: 'matched',
        evidence: `tidemarks.assets.base == "${hit.assets.base}"${subCard ? `; SubCard.HeroID == ${subCard.HeroID}` : ''}`
      };
    }
    return baseMatch;
  }
  if (assetRole.startsWith('skill-')) {
    const token = path.basename(rel).match(/^\d+_(.+?)__/)?.[1] ?? stem;
    const hit = entities.skills.find((row) => String(row.dataName || '').toLowerCase() === token.toLowerCase());
    if (hit) {
      return {
        ...baseMatch,
        entityId: hit.id,
        entityType: 'skill',
        entityName: typeof hit.name === 'string' ? hit.name : hit.name?.en ?? null,
        confidence: 'high',
        status: 'matched',
        evidence: `skills.dataName == "${hit.dataName}" (file token "${token}")`
      };
    }
    return baseMatch;
  }
  return baseMatch;
}

/** Map a website filename (legacy naming convention) to its entity/scope/mode. */
function matchSiteName(name, entities) {
  const stem = stripArtSuffix(name);
  const isSub = /Sub1$/i.test(stem);
  const base = isSub ? stem.replace(/Sub1$/i, '') : stem;
  const mode = /_idle(\.|$)/i.test(name) ? 'dynamic' : 'static';
  if (isSub) {
    const hit = entities.tidemarks.find((row) => String(row.assets?.base || '').toLowerCase() === base.toLowerCase());
    return hit ? { base: hit.assets.base, scope: 'tidemark', mode, entityType: 'tidemark', entityId: hit.id } : null;
  }
  const hit = entities.characters.find((row) => String(row.assets?.base || '').toLowerCase() === base.toLowerCase());
  return hit ? { base: hit.assets.base, scope: 'character', mode, entityType: 'character', entityId: hit.id } : null;
}

function targetPathFor(record, item) {
  return `static/assets/${record.entityType}s/${record.entityId}/${record.assetRole}-${item.sha256.slice(0, 12)}${item.ext}`;
}

function classifyPair(staging, website) {
  const arStaging = aspectRatio(staging);
  const arWebsite = aspectRatio(website);
  const arDelta = ratioDelta(arStaging, arWebsite);
  const evidence = {
    sha256: { staging: staging.sha256, website: website.sha256 },
    format: { staging: staging.format, website: website.format },
    dimensions: {
      staging: { width: staging.width, height: staging.height },
      website: { width: website.width, height: website.height }
    },
    aspectRatio: {
      staging: arStaging === null ? null : Math.round(arStaging * 1000) / 1000,
      website: arWebsite === null ? null : Math.round(arWebsite * 1000) / 1000,
      delta: arDelta === null ? null : Math.round(arDelta * 10000) / 10000
    },
    frames: { staging: staging.frames, website: website.frames },
    bytes: { staging: staging.bytes, website: website.bytes }
  };

  if (staging.sha256 === website.sha256) {
    evidence.conclusion = 'byte-identical SHA-256: the website copy is the staging original';
    return { classification: 'ORIGINAL', evidence };
  }

  const sameFormat = staging.format === website.format;
  const sameFrames = staging.frames === website.frames;
  const sameAspect = arDelta !== null && arDelta <= 0.01;
  // Allow 2px of rounding noise when comparing canvas sizes.
  const notUpscaled = website.width <= staging.width + 2 && website.height <= staging.height + 2;
  const smaller = website.width < staging.width || website.height < staging.height || website.bytes < staging.bytes;

  if (sameFormat && sameFrames && sameAspect && notUpscaled && smaller) {
    const resized = website.width < staging.width || website.height < staging.height;
    evidence.conclusion = resized
      ? `same ${staging.frames ?? 1} frame(s) and aspect ratio; website copy resized ${staging.width}x${staging.height} -> ${website.width}x${website.height} and recompressed`
      : `same ${staging.frames ?? 1} frame(s), dimensions and aspect ratio; website copy recompressed`;
    return { classification: 'DOWNGRADED', evidence };
  }

  evidence.conclusion = 'cannot prove the website copy derives from the staging original (format/frame/aspect/size evidence disagrees)';
  return { classification: 'UNKNOWN', evidence };
}

function duplicateContentGroups(items) {
  const bySha = new Map();
  for (const item of items) {
    const key = item.sha256;
    if (!bySha.has(key)) bySha.set(key, []);
    bySha.get(key).push(item);
  }
  const groups = [];
  for (const [sha, members] of bySha) {
    const names = new Set(members.map((member) => path.basename(member.file)));
    if (members.length > 1 && names.size > 1) {
      groups.push({
        sha256: sha,
        members: members.map((member) => ({ path: member.rel, name: path.basename(member.file), bytes: member.bytes }))
      });
    }
  }
  return groups.sort((a, b) => b.members.length - a.members.length || a.sha256.localeCompare(b.sha256));
}

function buildAudit() {
  const entities = loadEntities();
  const staged = walk(STAGING)
    .filter((file) => IMAGE_EXT.has(path.extname(file).toLowerCase()))
    .map((file) => ({
      file,
      rel: path.relative(STAGING, file).split(path.sep).join('/'),
      ...meta(file)
    }));
  const website = walk(SPLASH_DIR)
    .filter((file) => IMAGE_EXT.has(path.extname(file).toLowerCase()))
    .map((file) => ({
      file,
      rel: projectPath(file),
      publicPath: publicPath(file),
      name: path.basename(file),
      ...meta(file)
    }));
  const websiteByName = new Map(website.map((item) => [item.name, item]));

  const comparisons = [];
  const stagingOnly = [];
  const matchedNames = new Set();
  for (const item of staged) {
    const site = websiteByName.get(path.basename(item.file));
    if (!site) {
      stagingOnly.push(item);
      continue;
    }
    matchedNames.add(site.name);
    const result = classifyPair(item, site);
    comparisons.push({
      fileName: site.name,
      stagingPath: item.rel,
      websitePath: site.rel,
      classification: result.classification,
      evidence: result.evidence
    });
  }
  const websiteOnly = website.filter((item) => !matchedNames.has(item.name));

  const excluded = staged.filter((item) => roleFor(item.rel) === 'test-excluded');
  const stagingInventory = staged.map((item) => ({
    sourcePath: item.rel,
    assetRole: roleFor(item.rel),
    ext: item.ext,
    format: item.format,
    width: item.width,
    height: item.height,
    frames: item.frames,
    bytes: item.bytes,
    sha256: item.sha256,
    ...matchStaged(item.rel, entities)
  }));

  const counts = { ORIGINAL: 0, DOWNGRADED: 0, UNKNOWN: 0 };
  for (const comparison of comparisons) counts[comparison.classification] += 1;

  return {
    audit: {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      stagingRoot: homePath(STAGING),
      policy:
        'DOWNGRADED is only assigned when pixel dimensions, frame count, aspect ratio and format prove the website copy is a resized/recompressed derivative of the staging original - never from file size alone.',
      summary: {
        stagingFiles: walk(STAGING).length,
        stagingImages: staged.length,
        excluded: excluded.length,
        websiteSplashImages: website.length,
        compared: comparisons.length,
        original: counts.ORIGINAL,
        downgraded: counts.DOWNGRADED,
        unknownPairs: counts.UNKNOWN,
        stagingOnly: stagingOnly.length,
        websiteOnly: websiteOnly.length,
        duplicateContentGroups: duplicateContentGroups([...staged, ...website]).length
      },
      comparisons,
      stagingOnly: stagingOnly.map((item) => ({
        sourcePath: item.rel,
        classification: 'UNUSED',
        note: 'not present in the website static tree',
        format: item.format,
        width: item.width,
        height: item.height,
        frames: item.frames,
        bytes: item.bytes,
        sha256: item.sha256,
        ...matchStaged(item.rel, entities)
      })),
      websiteOnly: websiteOnly.map((item) => ({
        websitePath: item.rel,
        publicPath: item.publicPath,
        classification: 'UNKNOWN',
        note: 'no staging original with this filename; origin cannot be verified, file retained',
        format: item.format,
        width: item.width,
        height: item.height,
        frames: item.frames,
        bytes: item.bytes,
        sha256: item.sha256,
        ...(() => {
          const match = matchSiteName(item.name, entities);
          return match ? { base: match.base, entityType: match.entityType, entityId: match.entityId } : {};
        })()
      })),
      excluded: excluded.map((item) => ({ sourcePath: item.rel, reason: 'test fixture, not a game asset' })),
      duplicateContentGroups: duplicateContentGroups([...staged, ...website])
    },
    mapping: {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      policy:
        'Only data-backed matches are recorded. Entity mapping uses normalized game data (characters.assets.base, tidemarks.assets.base, skills.dataName), never filename similarity alone.',
      matched: stagingInventory.filter((item) => item.status === 'matched').length,
      unresolved: stagingInventory.filter((item) => item.status === 'unresolved').length,
      excluded: stagingInventory.filter((item) => item.status === 'excluded').length,
      records: stagingInventory
        .filter((item) => item.status === 'matched')
        .map((item) => ({
          entityId: item.entityId,
          entityType: item.entityType,
          assetRole: item.assetRole,
          sourcePath: item.sourcePath,
          targetPath: (() => {
            const comparison = comparisons.find((row) => row.fileName === path.basename(item.sourcePath));
            // Verified-legacy and unverifiable copies keep their current path;
            // everything else is addressed by content.
            if (comparison && comparison.classification !== 'DOWNGRADED') return comparison.websitePath;
            return targetPathFor(item, item);
          })(),
          format: item.ext.replace('.', ''),
          width: item.width,
          height: item.height,
          sha256: item.sha256,
          confidence: item.confidence,
          status: 'verified-mapping',
          evidence: item.evidence
        }))
    },
    entities
  };
}

function registryKey(entry) {
  return `${entry.base}|${entry.scope}|${entry.mode}`;
}

function buildRegistry(mapping, audit, entities) {
  const comparisonByName = new Map(audit.comparisons.map((item) => [item.fileName, item]));
  const entries = [];
  const deployed = [];
  const legacy = [];
  for (const record of mapping.records) {
    if (!record.assetRole.includes('splash') && !record.assetRole.startsWith('character-') && !record.assetRole.startsWith('tidemark-')) continue;
    const sourceAbs = path.join(STAGING, record.sourcePath);
    const sourceMeta = meta(sourceAbs);
    const siteName = path.basename(record.sourcePath);
    const site = fs.existsSync(path.join(SPLASH_DIR, siteName)) ? path.join(SPLASH_DIR, siteName) : null;
    const comparison = comparisonByName.get(siteName) ?? null;
    const entity = record.entityType === 'character'
      ? entities.characters.find((row) => row.id === record.entityId)
      : entities.tidemarks.find((row) => row.id === record.entityId);
    const scope = record.entityType;
    const mode = record.assetRole.endsWith('dynamic-splash') ? 'dynamic' : 'static';
    const base = entity?.assets?.base ?? null;
    if (!base) continue;

    let targetAbs = path.join(ROOT, record.targetPath);
    let source = 'r2-original';
    let classification = comparison?.classification ?? 'UNUSED';
    if (site && comparison?.classification === 'ORIGINAL') {
      targetAbs = site;
      source = 'legacy-original-verified';
    } else if (site && comparison?.classification === 'UNKNOWN') {
      targetAbs = site;
      source = 'legacy-unverified';
    } else if (site && comparison?.classification === 'DOWNGRADED') {
      deployed.push({ record, sourceAbs, targetAbs, sourceMeta, replacedLegacyPath: projectPath(site), classification });
    } else {
      deployed.push({ record, sourceAbs, targetAbs, sourceMeta, replacedLegacyPath: null, classification });
    }
    if (!site || comparison?.classification === 'DOWNGRADED') {
      fs.mkdirSync(path.dirname(targetAbs), { recursive: true });
      const existing = fs.existsSync(targetAbs) ? sha256(fs.readFileSync(targetAbs)) : null;
      if (existing !== sourceMeta.sha256) {
        if (existing && existing !== sourceMeta.sha256) {
          throw new Error(`refusing to overwrite ${projectPath(targetAbs)}: content differs from the staging original`);
        }
        fs.copyFileSync(sourceAbs, targetAbs);
      }
      const copied = sha256(fs.readFileSync(targetAbs));
      if (copied !== sourceMeta.sha256) throw new Error(`copy verification failed for ${projectPath(targetAbs)}`);
    }
    entries.push({
      base,
      scope,
      mode,
      entityType: record.entityType,
      entityId: record.entityId,
      assetRole: record.assetRole,
      path: publicPath(targetAbs),
      source,
      classification,
      sha256: sourceMeta.sha256,
      width: sourceMeta.width,
      height: sourceMeta.height,
      format: sourceMeta.format,
      frames: sourceMeta.frames,
      bytes: sourceMeta.bytes
    });
  }

  // Website files with no staging counterpart keep their legacy path but stay
  // in the single registry so build-data has one source of truth.
  for (const item of audit.websiteOnly) {
    const match = matchSiteName(path.basename(item.websitePath), entities);
    if (!match) continue;
    entries.push({
      base: match.base,
      scope: match.scope,
      mode: match.mode,
      entityType: match.entityType,
      entityId: match.entityId,
      assetRole: `${match.scope}-${match.mode}-splash`,
      path: item.publicPath,
      source: 'legacy-unverified',
      classification: 'UNKNOWN',
      sha256: item.sha256,
      width: item.width,
      height: item.height,
      format: item.format,
      frames: item.frames,
      bytes: item.bytes
    });
  }

  const seen = new Map();
  for (const entry of entries) {
    const key = registryKey(entry);
    if (seen.has(key)) {
      const previous = seen.get(key);
      // A verified original always wins over a legacy unverified file.
      if (previous.source === 'legacy-unverified' && entry.source !== 'legacy-unverified') {
        entries.splice(entries.indexOf(previous), 1);
      } else {
        throw new Error(`duplicate registry entry for ${key}: ${previous.path} and ${entry.path}`);
      }
    }
    seen.set(key, entry);
  }
  entries.sort((a, b) => a.base.localeCompare(b.base) || a.scope.localeCompare(b.scope) || a.mode.localeCompare(b.mode));
  return { entries, deployed };
}

function deploy() {
  const mapping = readJson(MAPPING_PATH);
  const audit = readJson(AUDIT_PATH);
  const entities = loadEntities();
  const { entries, deployed } = buildRegistry(mapping, audit, entities);

  const registry = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    generatedBy: 'scripts/assets/originals.mjs deploy',
    stagingRoot: homePath(STAGING),
    policy:
      'Every splash slot resolves through this registry. r2-original entries are byte-identical copies of the verified staging originals; legacy-original-verified entries were already byte-identical on the website; legacy-unverified entries have no staging original and are retained untouched.',
    assets: entries
  };
  writeJson(SPLASH_REGISTRY_PATH, registry);

  const skillIcons = [];
  const deployedSkills = [];
  const skillByName = new Map(entities.skills.map((row) => [String(row.dataName || '').toLowerCase(), row]));
  for (const record of mapping.records) {
    if (!record.assetRole.startsWith('skill-')) continue;
    const sourceAbs = path.join(STAGING, record.sourcePath);
    const sourceMeta = meta(sourceAbs);
    const targetAbs = path.join(ROOT, record.targetPath);
    fs.mkdirSync(path.dirname(targetAbs), { recursive: true });
    const existing = fs.existsSync(targetAbs) ? sha256(fs.readFileSync(targetAbs)) : null;
    if (existing !== sourceMeta.sha256) {
      if (existing) throw new Error(`refusing to overwrite ${projectPath(targetAbs)}: content differs`);
      fs.copyFileSync(sourceAbs, targetAbs);
    }
    const copied = sha256(fs.readFileSync(targetAbs));
    if (copied !== sourceMeta.sha256) throw new Error(`copy verification failed for ${projectPath(targetAbs)}`);
    deployedSkills.push({ sourceAbs, targetAbs, sourceMeta, record });
    skillIcons.push({
      skillId: record.entityId,
      dataName: skillByName.get(record.evidence.match(/dataName == "([^"]+)"/)?.[1]?.toLowerCase() ?? '')?.dataName ?? null,
      path: publicPath(targetAbs),
      sha256: sourceMeta.sha256,
      width: sourceMeta.width,
      height: sourceMeta.height,
      format: sourceMeta.format,
      bytes: sourceMeta.bytes
    });
  }
  skillIcons.sort((a, b) => a.skillId - b.skillId);
  writeJson(SKILL_REGISTRY_PATH, {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    generatedBy: 'scripts/assets/originals.mjs deploy',
    policy: 'Skill icons are byte-identical copies of the verified staging originals, addressed by skill id.',
    icons: skillIcons
  });

  // Update the mapping statuses in place (schema fields stay unchanged).
  const deployedKeys = new Set(deployed.map((item) => item.record.sourcePath));
  for (const item of deployedSkills) deployedKeys.add(item.record.sourcePath);
  for (const record of mapping.records) {
    if (deployedKeys.has(record.sourcePath)) record.status = 'deployed';
  }
  mapping.generatedAt = new Date().toISOString();
  writeJson(MAPPING_PATH, mapping);

  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    status: 'DEPLOYED',
    stagingRoot: homePath(STAGING),
    splashRegistry: projectPath(SPLASH_REGISTRY_PATH),
    skillIconRegistry: projectPath(SKILL_REGISTRY_PATH),
    deployedSplash: deployed.length,
    deployedSkills: deployedSkills.length,
    bytesCopied:
      deployed.reduce((sum, item) => sum + item.sourceMeta.bytes, 0) +
      deployedSkills.reduce((sum, item) => sum + item.sourceMeta.bytes, 0),
    replacedLegacy: deployed.filter((item) => item.replacedLegacyPath).length,
    assets: [
      ...deployed.map((item) => ({
        entityType: item.record.entityType,
        entityId: item.record.entityId,
        assetRole: item.record.assetRole,
        sourcePath: item.record.sourcePath,
        targetPath: projectPath(item.targetAbs),
        replacedLegacyPath: item.replacedLegacyPath,
        sha256: item.sourceMeta.sha256,
        verifiedSha256: sha256(fs.readFileSync(item.targetAbs)),
        bytes: item.sourceMeta.bytes,
        classification: item.classification
      })),
      ...deployedSkills.map((item) => ({
        entityType: 'skill',
        entityId: item.record.entityId,
        assetRole: item.record.assetRole,
        sourcePath: item.record.sourcePath,
        targetPath: projectPath(item.targetAbs),
        replacedLegacyPath: null,
        sha256: item.sourceMeta.sha256,
        verifiedSha256: sha256(fs.readFileSync(item.targetAbs)),
        bytes: item.sourceMeta.bytes,
        classification: 'UNUSED'
      }))
    ],
    notes: [
      'The R2 staging directory is read-only input and was not modified.',
      'Every deployed file is a byte-identical copy verified by SHA-256; no recompression, resize, crop or animated-to-static conversion.',
      'Legacy splash files are only scheduled for deletion after a replacement is verified and all references are migrated.'
    ]
  };
  writeJson(DEPLOYMENT_PATH, report);
  writeDeletionManifest({ audit, mapping, registry, deleteNow: false, testsConfirmed: false });
  console.log(
    JSON.stringify(
      {
        command: 'deploy',
        splashEntries: entries.length,
        deployedSplash: deployed.length,
        deployedSkills: deployedSkills.length,
        replacedLegacy: report.replacedLegacy
      },
      null,
      2
    )
  );
}

function textFiles() {
  const roots = ['src', 'scripts', 'tests', 'qa', 'docs', 'data', 'tools', 'config', 'contracts'];
  const files = [path.join(ROOT, 'README.md'), path.join(ROOT, 'PROGRESS.md'), path.join(ROOT, 'package.json')];
  for (const dir of roots) {
    const full = path.join(ROOT, dir);
    if (!fs.existsSync(full)) continue;
    for (const file of walk(full)) {
      if (/\.(md|json|jsonl|mjs|cjs|js|ts|svelte|css|rs|toml|yml|yaml|sh)$/.test(file)) files.push(file);
    }
  }
  return files;
}

const REFERENCE_SCAN_EXCLUSIONS = new Set([
  'data/assets/downgraded-assets-audit.json',
  'data/assets/asset-mapping.json',
  'data/assets/asset-deployment-report.json',
  'data/assets/legacy-image-deletion-manifest.json',
  'data/assets/asset-validation-report.json',
  // Generated snapshots of the static tree / R2 pipeline state. They are
  // regenerated by assets:scan / assets:manifest and are not runtime consumers.
  'data/assets/asset-inventory.json',
  'data/assets/asset-inventory-report.md',
  'data/assets/asset-categories.json',
  'static/data/assets/asset-manifest.json'
]);

const REFERENCE_SCAN_EXCLUDED_PREFIXES = [
  // Ephemeral QA/build artifacts, not source or data consumers.
  'qa/reports/',
  'qa/.runtime/',
  '.runtime/',
  'build/',
  '.svelte-kit/',
  'node_modules/'
];

function referencesTo(needle) {
  const hits = [];
  for (const file of textFiles()) {
    const rel = projectPath(file);
    if (REFERENCE_SCAN_EXCLUSIONS.has(rel)) continue;
    if (REFERENCE_SCAN_EXCLUDED_PREFIXES.some((prefix) => rel.startsWith(prefix))) continue;
    let text;
    try {
      if (fs.statSync(file).size > 4_000_000) continue;
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const index = text.indexOf(needle);
    if (index === -1) continue;
    const line = text.slice(0, index).split('\n').length;
    hits.push(`${rel}:${line}`);
  }
  return hits;
}

function writeDeletionManifest({ audit, mapping, registry, deleteNow, testsConfirmed }) {
  const previous = fs.existsSync(DELETION_PATH) ? readJson(DELETION_PATH) : null;
  const comparisonByName = new Map(audit.comparisons.map((item) => [item.fileName, item]));
  const records = [];
  const retained = [];
  for (const record of mapping.records) {
    if (!record.assetRole.includes('splash')) continue;
    const siteName = path.basename(record.sourcePath);
    const sitePath = path.join(SPLASH_DIR, siteName);
    if (!fs.existsSync(sitePath)) continue;
    const comparison = comparisonByName.get(siteName);
    const oldPublic = publicPath(sitePath);
    const replacementEntry = registry.assets.find(
      (entry) => entry.assetRole === record.assetRole && entry.entityId === record.entityId && entry.path !== oldPublic
    );
    if (!comparison) continue;
    if (comparison.classification !== 'DOWNGRADED') {
      retained.push({
        oldPath: projectPath(sitePath),
        publicPath: oldPublic,
        reason:
          comparison.classification === 'ORIGINAL'
            ? 'website copy is already byte-identical to the staging original'
            : 'no provable staging original; origin unknown, file retained'
      });
      continue;
    }
    if (!replacementEntry) {
      retained.push({ oldPath: projectPath(sitePath), publicPath: oldPublic, reason: 'no verified replacement in the splash registry' });
      continue;
    }
    const replacementAbs = path.join(STATIC_DIR, replacementEntry.path);
    const replacementExists = fs.existsSync(replacementAbs) && sha256(fs.readFileSync(replacementAbs)) === replacementEntry.sha256;
    const references = referencesTo(`assets/splash/${siteName}`);
    const verified = replacementExists && references.length === 0;
    records.push({
      oldPath: projectPath(sitePath),
      replacementPath: path.join('static', replacementEntry.path.replace(/^\//, '')),
      entityId: record.entityId,
      reason: `DOWNGRADED: ${comparison.evidence.dimensions.website.width}x${comparison.evidence.dimensions.website.height} -> ${comparison.evidence.dimensions.staging.width}x${comparison.evidence.dimensions.staging.height}, ${comparison.evidence.frames.website} frame(s) preserved`,
      verified,
      verification: {
        replacementExists,
        replacementShaMatches: replacementExists,
        remainingReferences: references
      },
      deletionStatus: 'pending'
    });
  }
  for (const item of audit.websiteOnly) {
    retained.push({
      oldPath: item.websitePath,
      publicPath: item.publicPath,
      reason: 'no staging original with this filename; origin unknown, file retained'
    });
  }

  let deleted = 0;
  // Keep records of files deleted by an earlier run: they no longer exist on
  // disk, so they cannot be rediscovered from the current tree.
  for (const record of previous?.records ?? []) {
    if (record.deletionStatus !== 'deleted') continue;
    if (fs.existsSync(path.join(ROOT, record.oldPath))) continue;
    if (records.some((item) => item.oldPath === record.oldPath)) continue;
    records.push(record);
    deleted += 1;
  }
  for (const record of records) {
    if (record.deletionStatus === 'deleted') continue;
    if (!record.verified) continue;
    if (!deleteNow || !testsConfirmed) continue;
    fs.unlinkSync(path.join(ROOT, record.oldPath));
    record.deletionStatus = 'deleted';
    deleted += 1;
  }
  if (!deleteNow) {
    for (const record of records) {
      if (record.deletionStatus === 'deleted') continue;
      record.deletionStatus = record.verified ? 'ready' : 'pending';
    }
  }

  const manifest = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    policy:
      'A legacy image is deleted only when a verified replacement is referenced, no reference to the old path remains outside the migration reports, and the production build plus tests pass. Unknown-origin images are never deleted.',
    summary: {
      candidates: records.length,
      ready: records.filter((record) => record.deletionStatus === 'ready').length,
      deleted,
      pending: records.filter((record) => record.deletionStatus === 'pending').length,
      retained: retained.length
    },
    records,
    retained
  };
  writeJson(DELETION_PATH, manifest);
  return manifest;
}

function cleanup() {
  const audit = readJson(AUDIT_PATH);
  const mapping = readJson(MAPPING_PATH);
  const registry = readJson(SPLASH_REGISTRY_PATH);
  const manifest = writeDeletionManifest({
    audit,
    mapping,
    registry,
    deleteNow: flags.has('--delete'),
    testsConfirmed: flags.has('--confirm-tests-passed')
  });
  console.log(JSON.stringify({ command: 'cleanup', ...manifest.summary }, null, 2));
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
function parseWebpDetails(buffer) {
  const u16le = (offset) => buffer[offset] | (buffer[offset + 1] << 8);
  const u24le = (offset) => buffer[offset] | (buffer[offset + 1] << 8) | (buffer[offset + 2] << 16);
  const u32le = (offset) =>
    buffer[offset] + (buffer[offset + 1] << 8) + (buffer[offset + 2] << 16) + (buffer[offset + 3] << 24);
  if (buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') return null;
  let offset = 12;
  let animated = false;
  let alpha = false;
  let loop = null;
  let frames = 0;
  let width = 0;
  let height = 0;
  while (offset + 8 <= buffer.length) {
    const fourcc = buffer.toString('ascii', offset, offset + 4);
    const length = u32le(offset + 4);
    const data = offset + 8;
    if (data + length > buffer.length) break;
    if (fourcc === 'VP8X' && length >= 10) {
      animated = Boolean(buffer[data] & 0x02);
      alpha = Boolean(buffer[data] & 0x10);
      width = u24le(data + 4) + 1;
      height = u24le(data + 7) + 1;
    } else if (fourcc === 'ANIM' && length >= 6) {
      loop = u16le(data + 4);
    } else if (fourcc === 'ANMF') {
      frames += 1;
    }
    offset = data + length + (length % 2);
  }
  return { animated, alpha, loop, frames, width, height };
}

function pngDetails(buffer) {
  const u32be = (offset) =>
    ((buffer[offset] << 24) >>> 0) + (buffer[offset + 1] << 16) + (buffer[offset + 2] << 8) + buffer[offset + 3];
  if (buffer.toString('hex', 0, 8) !== '89504e470d0a1a0a') return null;
  return {
    width: u32be(16),
    height: u32be(20),
    complete: buffer.toString('ascii', buffer.length - 8, buffer.length - 4) === 'IEND'
  };
}

function argValue(name) {
  const args = process.argv.slice(3);
  const index = args.indexOf(name);
  if (index >= 0) return args[index + 1] ?? null;
  const prefixed = args.find((arg) => arg.startsWith(`${name}=`));
  return prefixed ? prefixed.slice(name.length + 1) : null;
}

function validate() {
  const registry = readJson(SPLASH_REGISTRY_PATH);
  const skills = readJson(SKILL_REGISTRY_PATH);
  const audit = readJson(AUDIT_PATH);
  const manifest = fs.existsSync(DELETION_PATH) ? readJson(DELETION_PATH) : null;
  const errors = [];
  const warnings = [];
  const integrity = { splash: 0, skills: 0, animated: 0, png: 0 };

  const checkEntry = (entry, label) => {
    for (const field of ['path', 'sha256', 'format', 'width', 'height', 'bytes']) {
      if (!entry[field]) errors.push(`${label}: registry entry is missing ${field} (${entry.path ?? 'no path'})`);
    }
    const abs = path.join(STATIC_DIR, entry.path);
    if (!fs.existsSync(abs)) {
      errors.push(`${label}: missing file ${entry.path}`);
      return;
    }
    if (fs.statSync(abs).size !== entry.bytes) errors.push(`${label}: byte size differs from the registry for ${entry.path}`);
    if (!entry.path.startsWith('/assets/')) errors.push(`${label}: path is not a local static asset: ${entry.path}`);
    if (/r2\.dev|^https?:/.test(entry.path)) errors.push(`${label}: remote URL in registry: ${entry.path}`);
    const buffer = fs.readFileSync(abs);
    if (sha256(buffer) !== entry.sha256) errors.push(`${label}: SHA-256 mismatch for ${entry.path}`);
    if (entry.width && entry.height) {
      const info = imageMetadata(buffer, path.extname(abs).toLowerCase());
      if (info.width !== entry.width || info.height !== entry.height) {
        errors.push(`${label}: dimension mismatch for ${entry.path} (${info.width}x${info.height} != ${entry.width}x${entry.height})`);
      }
      if (entry.format?.includes('WebP')) {
        const details = parseWebpDetails(buffer);
        if (!details?.animated) errors.push(`${label}: ${entry.path} is not animated`);
        if (details && details.frames !== entry.frames) errors.push(`${label}: frame count changed for ${entry.path}`);
        if (details && details.loop !== 0) errors.push(`${label}: ${entry.path} does not loop infinitely`);
        if (details && !details.alpha) errors.push(`${label}: ${entry.path} lost alpha`);
        integrity.animated += 1;
      } else if (entry.format === 'PNG') {
        const details = pngDetails(buffer);
        if (!details?.complete) errors.push(`${label}: truncated PNG ${entry.path}`);
        integrity.png += 1;
      }
    }
  };
  for (const entry of registry.assets) checkEntry(entry, 'splash');
  integrity.splash = registry.assets.length;
  for (const entry of skills.icons) checkEntry(entry, `skill:${entry.skillId}`);
  integrity.skills = skills.icons.length;

  // The staging originals must be untouched: the audit recorded their hashes.
  let stagingChecked = 0;
  for (const item of [...audit.comparisons.map((row) => ({ rel: row.stagingPath, sha: row.evidence.sha256.staging })), ...audit.stagingOnly.map((row) => ({ rel: row.sourcePath, sha: row.sha256 }))]) {
    const abs = path.join(STAGING, item.rel);
    if (!fs.existsSync(abs)) {
      errors.push(`staging: missing original ${item.rel}`);
      continue;
    }
    if (sha256(fs.readFileSync(abs)) !== item.sha) errors.push(`staging: original changed since audit: ${item.rel}`);
    stagingChecked += 1;
  }

  // Broken static references from src and normalized data.
  const broken = [];
  const seen = new Set();
  for (const file of [...walk(path.join(ROOT, 'src')), ...walk(path.join(ROOT, 'data', 'normalized'))]) {
    if (!/\.(svelte|ts|js|mjs|json)$/.test(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(/["'`](\/(?:assets|placeholders)\/[^"'`\s?#]+)/g)) {
      const ref = match[1];
      if (seen.has(ref)) continue;
      seen.add(ref);
      if (!fs.existsSync(path.join(STATIC_DIR, ref))) broken.push({ reference: ref, firstSeenIn: projectPath(file) });
    }
  }
  if (broken.length) errors.push(...broken.map((item) => `broken reference ${item.reference} in ${item.firstSeenIn}`));

  // Deletion manifest consistency.
  let deletion = { candidates: 0, deleted: 0, pending: 0, retained: 0, inconsistencies: 0 };
  if (manifest) {
    deletion = {
      candidates: manifest.records.length,
      deleted: manifest.records.filter((record) => record.deletionStatus === 'deleted').length,
      pending: manifest.records.filter((record) => record.deletionStatus !== 'deleted').length,
      retained: manifest.retained.length,
      inconsistencies: 0
    };
    for (const record of manifest.records) {
      const exists = fs.existsSync(path.join(ROOT, record.oldPath));
      if (record.deletionStatus === 'deleted' && exists) {
        deletion.inconsistencies += 1;
        errors.push(`deletion manifest: ${record.oldPath} marked deleted but still exists`);
      }
      if (record.deletionStatus !== 'deleted' && !exists) {
        deletion.inconsistencies += 1;
        errors.push(`deletion manifest: ${record.oldPath} is missing but not marked deleted`);
      }
      if (!fs.existsSync(path.join(ROOT, record.replacementPath))) {
        errors.push(`deletion manifest: replacement missing ${record.replacementPath}`);
      }
    }
    for (const record of manifest.retained) {
      if (!fs.existsSync(path.join(ROOT, record.oldPath))) warnings.push(`retained legacy file is gone: ${record.oldPath}`);
    }
  } else {
    warnings.push('legacy deletion manifest not generated yet');
  }

  const commands = {
    check: argValue('--check') ?? 'NOT RUN',
    test: argValue('--test') ?? 'NOT RUN',
    build: argValue('--build') ?? 'NOT RUN',
    qa: argValue('--qa') ?? 'NOT TESTED'
  };
  const status = errors.length ? 'FAIL' : Object.values(commands).some((value) => value === 'NOT RUN') ? 'PASS (asset integrity only; commands pending)' : 'PASS';
  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    status,
    stagingRoot: homePath(STAGING),
    registries: {
      splash: projectPath(SPLASH_REGISTRY_PATH),
      skillIcons: projectPath(SKILL_REGISTRY_PATH)
    },
    integrity: {
      splashEntries: integrity.splash,
      skillIcons: integrity.skills,
      animatedWebpVerified: integrity.animated,
      pngVerified: integrity.png,
      stagingOriginalsChecked: stagingChecked
    },
    brokenStaticReferences: broken,
    deletion,
    commands,
    errors,
    warnings
  };
  writeJson(VALIDATION_PATH, report);
  console.log(JSON.stringify({ command: 'validate', status, errors: errors.length, warnings: warnings.length, ...report.integrity }, null, 2));
  if (errors.length) process.exitCode = 1;
}

switch (command) {
  case 'audit': {
    const { audit, mapping } = buildAudit();
    writeJson(AUDIT_PATH, audit);
    writeJson(MAPPING_PATH, mapping);
    console.log(JSON.stringify({ command: 'audit', ...audit.summary, mapped: mapping.matched, unresolved: mapping.unresolved, excluded: mapping.excluded }, null, 2));
    break;
  }
  case 'deploy':
    deploy();
    break;
  case 'cleanup':
    cleanup();
    break;
  case 'validate':
    validate();
    break;
  default:
    console.error(`Unknown subcommand: ${command}. Use audit | deploy | cleanup | validate.`);
    process.exit(2);
}
