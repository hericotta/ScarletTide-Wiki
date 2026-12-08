#!/usr/bin/env node
/**
 * Zero-dependency asset validator.
 *
 * Checks static/assets for:
 * - unreadable, empty, truncated or malformed image files
 * - PNG / APNG / WebP / animated WebP / GIF / JPEG / SVG / MP4 / WebM headers
 * - animation frame counts, loop metadata and declared canvas size
 * - duplicate files (same SHA-256)
 * - asset paths referenced from data/normalized and src/ that do not exist
 * - optional comparison against the original Zeroera Asset directory
 *
 * Usage:
 *   node scripts/validate-assets.mjs
 *   node scripts/validate-assets.mjs --source "/path/to/Zeroera Asset"
 *   node scripts/validate-assets.mjs --json docs/asset-validation-report.json
 *   node scripts/validate-assets.mjs --manifest docs/asset-manifest.json
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSET_DIR = path.join(ROOT, 'static');
const NORMALIZED_DIR = path.join(ROOT, 'data', 'normalized');
const SRC_DIR = path.join(ROOT, 'src');

const args = process.argv.slice(2);
function argValue(name) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : null;
}
const SOURCE_DIR = argValue('--source') || process.env.ZEROERA_ASSET_DIR || null;
const JSON_OUT = argValue('--json');
const MANIFEST_OUT = argValue('--manifest');

const errors = [];
const warnings = [];
const images = [];
const videos = [];
const other = [];

function fail(file, message) {
  errors.push({ file, message });
}
function warn(file, message) {
  warnings.push({ file, message });
}
function rel(p) {
  return path.relative(ROOT, p) || p;
}
function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}
function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function aspectRatio(width, height) {
  if (!width || !height) return null;
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const divisor = gcd(width, height);
  return `${width / divisor}:${height / divisor}`;
}
const MIME_BY_EXT = {
  '.png': 'image/png',
  '.apng': 'image/apng',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.tiff': 'image/tiff',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.json': 'application/json'
};
function mimeType(ext) {
  return MIME_BY_EXT[ext] || 'application/octet-stream';
}
function publicPath(file) {
  return `/${path.relative(path.join(ROOT, 'static'), file).split(path.sep).join('/')}`;
}

function walk(dir) {
  const out = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

const u16le = (b, o) => b[o] | (b[o + 1] << 8);
const u24le = (b, o) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
const u32be = (b, o) => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
const u32le = (b, o) => b[o] + (b[o + 1] << 8) + (b[o + 2] << 16) + (b[o + 3] << 24);

function parsePng(buf) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (buf.length < 8 || !sig.every((v, i) => buf[i] === v)) return { error: 'invalid PNG signature' };
  let off = 8;
  let width = 0;
  let height = 0;
  let frames = 1;
  let loop = null;
  let sawIend = false;
  while (off + 12 <= buf.length) {
    const len = u32be(buf, off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const dataOff = off + 8;
    if (dataOff + len + 4 > buf.length) return { error: `truncated ${type} chunk` };
    if (type === 'IHDR' && len >= 8) {
      width = u32be(buf, dataOff);
      height = u32be(buf, dataOff + 4);
    } else if (type === 'acTL' && len >= 8) {
      frames = u32be(buf, dataOff);
      loop = u32be(buf, dataOff + 4); // 0 = infinite
    } else if (type === 'IEND') {
      sawIend = true;
      break;
    }
    off = dataOff + len + 4;
  }
  if (!sawIend) return { error: 'missing IEND (truncated PNG)' };
  if (!width || !height) return { error: 'missing IHDR dimensions' };
  return { format: frames > 1 ? 'APNG' : 'PNG', width, height, frames, loop, animated: frames > 1 };
}

function parseWebp(buf) {
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') {
    return { error: 'invalid WebP RIFF header' };
  }
  const declared = u32le(buf, 4);
  const expected = declared + 8;
  if (buf.length !== expected) {
    // Some writers pad the RIFF size; only a short file is fatal.
    if (buf.length < expected) return { error: `truncated RIFF payload (${buf.length} of ${expected} bytes)` };
    warn('', `RIFF size ${expected} does not match file size ${buf.length}`);
  }
  let off = 12;
  let width = 0;
  let height = 0;
  let animated = false;
  let alpha = false;
  let loop = null;
  let frames = 0;
  let durationMs = 0;
  while (off + 8 <= buf.length) {
    const fourcc = buf.toString('ascii', off, off + 4);
    const len = u32le(buf, off + 4);
    const dataOff = off + 8;
    if (dataOff + len > buf.length) return { error: `truncated ${fourcc} chunk` };
    if (fourcc === 'VP8X' && len >= 10) {
      const flags = buf[dataOff];
      animated = Boolean(flags & 0x02);
      alpha = Boolean(flags & 0x10);
      width = u24le(buf, dataOff + 4) + 1;
      height = u24le(buf, dataOff + 7) + 1;
    } else if (fourcc === 'ANIM' && len >= 6) {
      loop = u16le(buf, dataOff + 4);
    } else if (fourcc === 'ANMF') {
      frames += 1;
      if (len >= 15) durationMs += u24le(buf, dataOff + 12);
    } else if (fourcc === 'VP8 ' && len >= 10) {
      // Fallback dimensions for still lossy WebP.
      if (!width) {
        width = u16le(buf, dataOff + 6) & 0x3fff;
        height = u16le(buf, dataOff + 8) & 0x3fff;
      }
    }
    off = dataOff + len + (len % 2);
  }
  if (!width || !height) return { error: 'missing WebP canvas dimensions' };
  if (animated && frames === 0) return { error: 'animation flag set but no ANMF frames' };
  return {
    format: animated ? 'Animated WebP' : 'WebP',
    width,
    height,
    frames: animated ? frames : 1,
    loop,
    durationMs,
    alpha,
    animated
  };
}

function parseGif(buf) {
  const header = buf.toString('ascii', 0, 6);
  if (header !== 'GIF87a' && header !== 'GIF89a') return { error: 'invalid GIF header' };
  if (buf.length < 13) return { error: 'truncated GIF logical screen descriptor' };
  const width = u16le(buf, 6);
  const height = u16le(buf, 8);
  const packed = buf[10];
  let off = 13;
  if (packed & 0x80) off += 3 * (1 << ((packed & 0x07) + 1));
  let frames = 0;
  let loop = null;
  let sawTrailer = false;
  function skipSubBlocks() {
    while (off < buf.length) {
      const size = buf[off++];
      if (size === 0) return true;
      off += size;
    }
    return false;
  }
  while (off < buf.length) {
    const b = buf[off++];
    if (b === 0x3b) {
      sawTrailer = true;
      break;
    }
    if (b === 0x21) {
      const label = buf[off++];
      if (label === 0xff) {
        const size = buf[off];
        const app = buf.toString('ascii', off + 1, off + 1 + size);
        off += 1 + size;
        if (app.startsWith('NETSCAPE')) {
          // sub-block: size(3), id(1), loop count LE16
          if (buf[off] === 3) loop = u16le(buf, off + 2);
          off += 1 + buf[off];
        }
        if (!skipSubBlocks()) return { error: 'truncated GIF application extension' };
      } else {
        if (!skipSubBlocks()) return { error: 'truncated GIF extension' };
      }
    } else if (b === 0x2c) {
      frames += 1;
      if (off + 9 > buf.length) return { error: 'truncated GIF image descriptor' };
      const local = buf[off + 8];
      off += 9;
      if (local & 0x80) off += 3 * (1 << ((local & 0x07) + 1));
      off += 1; // LZW minimum code size
      if (!skipSubBlocks()) return { error: 'truncated GIF image data' };
    } else {
      return { error: `unexpected GIF block 0x${b.toString(16)}` };
    }
  }
  if (!sawTrailer) return { error: 'missing GIF trailer (truncated)' };
  if (!frames) return { error: 'GIF has no frames' };
  return { format: 'GIF', width, height, frames, loop, animated: frames > 1 };
}

function parseJpeg(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return { error: 'invalid JPEG SOI' };
  let off = 2;
  while (off + 4 <= buf.length) {
    if (buf[off] !== 0xff) {
      off += 1;
      continue;
    }
    const marker = buf[off + 1];
    off += 2;
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (off + 2 > buf.length) break;
    const len = (buf[off] << 8) + buf[off + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (off + 7 > buf.length) break;
      return {
        format: 'JPEG',
        width: (buf[off + 5] << 8) + buf[off + 6],
        height: (buf[off + 3] << 8) + buf[off + 4],
        frames: 1,
        animated: false
      };
    }
    off += len;
  }
  return { error: 'JPEG has no SOF dimensions (truncated?)' };
}

function parseSvg(buf) {
  const text = buf.toString('utf8');
  if (!/<svg[\s>]/i.test(text)) return { error: 'SVG root element not found' };
  const w = text.match(/\bwidth=["']([\d.]+)/i);
  const h = text.match(/\bheight=["']([\d.]+)/i);
  const vb = text.match(/\bviewBox=["']([^"']+)/i);
  let width = w ? Number(w[1]) : 0;
  let height = h ? Number(h[1]) : 0;
  if ((!width || !height) && vb) {
    const parts = vb[1].trim().split(/[\s,]+/).map(Number);
    width = width || parts[2] || 0;
    height = height || parts[3] || 0;
  }
  return { format: 'SVG', width, height, frames: 1, animated: false };
}

function parseVideo(buf) {
  const head = buf.toString('ascii', 4, 8);
  if (head === 'ftyp') {
    const brand = buf.toString('ascii', 8, 12);
    const hasMoov = buf.includes(Buffer.from('moov'));
    return { format: 'MP4', width: 0, height: 0, frames: 1, animated: false, brand, complete: hasMoov };
  }
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { format: 'WebM', width: 0, height: 0, frames: 1, animated: false };
  }
  return { error: 'unrecognised video container' };
}

function probe(file, buf) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.png' || ext === '.apng') return parsePng(buf);
  if (ext === '.webp') return parseWebp(buf);
  if (ext === '.gif') return parseGif(buf);
  if (ext === '.jpg' || ext === '.jpeg') return parseJpeg(buf);
  if (ext === '.svg') return parseSvg(buf);
  if (ext === '.mp4' || ext === '.webm' || ext === '.mov' || ext === '.mkv') return parseVideo(buf);
  if (ext === '.json') {
    try {
      JSON.parse(buf.toString('utf8'));
      return { format: 'JSON', width: 0, height: 0, frames: 1, animated: false };
    } catch (e) {
      return { error: `invalid JSON: ${e.message}` };
    }
  }
  return { format: ext.replace('.', '').toUpperCase() || 'unknown', width: 0, height: 0, frames: 1, animated: false, unverified: true };
}

function mimeMatches(ext, info) {
  const f = String(info.format || '').toLowerCase();
  if (ext === '.png' || ext === '.apng') return f === 'png' || f === 'apng';
  if (ext === '.webp') return f === 'webp' || f === 'animated webp';
  if (ext === '.gif') return f === 'gif';
  if (ext === '.jpg' || ext === '.jpeg') return f === 'jpeg';
  if (ext === '.svg') return f === 'svg';
  return true;
}

// ---------------------------------------------------------------- scan assets
const hashes = new Map();
if (!fs.existsSync(ASSET_DIR)) {
  fail(rel(ASSET_DIR), 'asset directory does not exist');
} else {
  const files = walk(ASSET_DIR);
  for (const file of files) {
    const buf = fs.readFileSync(file);
    const ext = path.extname(file).toLowerCase();
    const record = {
      file: rel(file),
      bytes: buf.length,
      sha256: sha256(buf),
      ...probe(file, buf)
    };
    if (!buf.length) fail(record.file, 'empty file');
    if (record.error) fail(record.file, record.error);
    else if (!mimeMatches(ext, record)) fail(record.file, `extension ${ext} does not match detected ${record.format}`);
    if (record.animated) {
      if (record.frames < 2) fail(record.file, `animated asset declares ${record.frames} frame(s)`);
      if (record.loop !== 0 && record.loop !== null) {
        warn(record.file, `animation loop count is ${record.loop} (finite); expected 0 for continuous loop`);
      }
    }
    if (hashes.has(record.sha256)) warn(record.file, `duplicate of ${hashes.get(record.sha256)}`);
    else hashes.set(record.sha256, record.file);
    if (/^\.(mp4|webm|mov|mkv)$/.test(ext)) videos.push(record);
    else if (/^\.(png|apng|webp|gif|jpg|jpeg|svg|avif|bmp|tiff)$/.test(ext)) images.push(record);
    else other.push(record);
  }
}

// ------------------------------------------------------- scan referenced paths
const referenced = new Map();
function collectReferences(text, origin) {
  for (const match of text.matchAll(/["'`(](\/assets\/[^"'`)\s?#]+)/g)) {
    const p = match[1];
    if (!referenced.has(p)) referenced.set(p, new Set());
    referenced.get(p).add(origin);
  }
}
if (fs.existsSync(NORMALIZED_DIR)) {
  for (const file of walk(NORMALIZED_DIR)) {
    if (file.endsWith('.json')) collectReferences(fs.readFileSync(file, 'utf8'), rel(file));
  }
} else {
  warn(rel(NORMALIZED_DIR), 'normalized data not built; run npm run data:build to check references');
}
if (fs.existsSync(SRC_DIR)) {
  for (const file of walk(SRC_DIR)) {
    if (/\.(svelte|ts|js|css)$/.test(file)) collectReferences(fs.readFileSync(file, 'utf8'), rel(file));
  }
}
const missingRefs = [];
for (const [p, origins] of referenced) {
  const target = path.join(ROOT, 'static', p);
  if (!fs.existsSync(target)) {
    missingRefs.push({ path: p, referencedBy: [...origins] });
    fail(p, `referenced asset is missing (from ${[...origins].join(', ')})`);
  }
}

// --------------------------------------------------- map assets to game entities
const entityMappings = new Map();
function addMapping(assetPath, mapping) {
  if (!assetPath) return;
  if (!entityMappings.has(assetPath)) entityMappings.set(assetPath, []);
  entityMappings.get(assetPath).push(mapping);
}
function displayName(entity) {
  const name = entity?.name;
  if (!name || typeof name !== 'object') return null;
  return name.vi || name.en || name.zh || null;
}
const charactersFile = path.join(NORMALIZED_DIR, 'characters.json');
const tideScarsFile = path.join(NORMALIZED_DIR, 'tide-scars.json');
if (fs.existsSync(charactersFile)) {
  const characters = readJson(charactersFile);
  const tideScars = fs.existsSync(tideScarsFile) ? readJson(tideScarsFile) : [];
  const tideUsage = new Map();
  for (const card of tideScars) {
    for (const key of ['subAnimatedSrc', 'subStaticSrc']) {
      const src = card.assets?.[key];
      if (!src) continue;
      if (!tideUsage.has(src)) tideUsage.set(src, []);
      tideUsage.get(src).push(card.path);
    }
  }
  for (const character of characters) {
    const assets = character.assets || {};
    const roles = [
      ['animatedSrc', 'hero-animated'],
      ['staticSrc', 'hero-still'],
      ['subAnimatedSrc', 'tidemark-animated'],
      ['subStaticSrc', 'tidemark-still']
    ];
    for (const [key, role] of roles) {
      const src = assets[key];
      if (!src) continue;
      const usedBy = role.startsWith('hero-')
        ? [character.path]
        : tideUsage.get(src) || [character.path];
      addMapping(src, {
        entity_type: 'character',
        entity_id: character.id,
        entity_name: displayName(character),
        role,
        used_by: usedBy
      });
    }
  }
}

// -------------------------------------------------- compare with source folder
const sourceComparison = [];
const sourceDuplicates = [];
const sourceByBasename = new Map();
const seenSourceHashes = new Map();
if (SOURCE_DIR) {
  if (!fs.existsSync(SOURCE_DIR)) {
    fail(SOURCE_DIR, 'source asset directory does not exist');
  } else {
    for (const file of walk(SOURCE_DIR)) {
      const name = path.basename(file);
      const buf = fs.readFileSync(file);
      const sourceHash = sha256(buf);
      const info = probe(file, buf);
      const local = [...images, ...videos, ...other].find((a) => path.basename(a.file) === name);
      const derived = Boolean(
        local &&
        sourceHash !== local.sha256 &&
        local.error === undefined &&
        info.error === undefined &&
        Boolean(info.animated) === Boolean(local.animated) &&
        (info.frames ?? 1) === (local.frames ?? 1) &&
        (info.loop ?? null) === (local.loop ?? null) &&
        (info.durationMs ?? null) === (local.durationMs ?? null) &&
        (local.width || 0) <= (info.width || 0) &&
        (local.height || 0) <= (info.height || 0) + 2 &&
        local.bytes < buf.length &&
        (!info.alpha || local.alpha)
      );
      const projectStatus = !local
        ? 'not_in_project'
        : sourceHash === local.sha256
          ? 'identical'
          : derived
            ? 'derived'
            : 'different';
      const entry = {
        original_filename: name,
        relative_path: path.relative(SOURCE_DIR, file).split(path.sep).join('/'),
        absolute_path: file,
        bytes: buf.length,
        sha256: sourceHash,
        format: info.format || path.extname(name).slice(1).toUpperCase(),
        width: info.width ?? null,
        height: info.height ?? null,
        aspect_ratio: aspectRatio(info.width, info.height),
        frames: info.frames ?? 1,
        animated: Boolean(info.animated),
        alpha: Boolean(info.alpha),
        loop: info.loop ?? null,
        duration_ms: info.durationMs ?? null,
        project_path: local?.file ?? null,
        project_sha256: local?.sha256 ?? null,
        project_width: local?.width ?? null,
        project_height: local?.height ?? null,
        project_bytes: local?.bytes ?? null,
        project_status: projectStatus,
        status: projectStatus,
        derived,
        verification_status: info.error ? 'decode_error' : 'verified'
      };
      if (info.error) {
        entry.error = info.error;
        warn(`source:${name}`, info.error);
      }
      if (seenSourceHashes.has(sourceHash)) {
        entry.duplicate_of = seenSourceHashes.get(sourceHash);
        sourceDuplicates.push({ file: name, duplicate_of: entry.duplicate_of });
      } else {
        seenSourceHashes.set(sourceHash, name);
      }
      sourceComparison.push(entry);
      sourceByBasename.set(name, entry);
    }
  }
}

// ---------------------------------------------------- build centralized manifest
const manifest = [...images, ...videos, ...other].map((asset) => {
  const absolute = path.join(ROOT, asset.file);
  const assetPath = publicPath(absolute);
  const mappings = entityMappings.get(assetPath) || [];
  const primary = mappings[0] || null;
  const name = path.basename(asset.file);
  const source = sourceByBasename.get(name) || null;
  const ext = path.extname(asset.file).toLowerCase();
  const role = primary?.role || null;
  let assetType = 'unclassified';
  if (role === 'hero-animated' || role === 'tidemark-animated') assetType = 'character-animation';
  else if (role === 'hero-still' || role === 'tidemark-still') assetType = 'character-artwork';
  else if (ext === '.svg') assetType = 'ui-icon';
  let loopBehavior = 'static';
  if (asset.animated) loopBehavior = asset.loop === 0 || asset.loop === null ? 'infinite' : `finite:${asset.loop}`;
  return {
    asset_id: primary
      ? `${primary.entity_type}-${primary.entity_id}-${role}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-')
      : `asset-${asset.sha256.slice(0, 12)}`,
    original_filename: name,
    original_path: source?.absolute_path || absolute,
    original_relative_path: source?.relative_path || path.relative(ROOT, absolute).split(path.sep).join('/'),
    normalized_path: assetPath,
    asset_type: assetType,
    entity_type: primary?.entity_type ?? null,
    entity_id: primary?.entity_id ?? null,
    entity_name: primary?.entity_name ?? null,
    role,
    used_by: primary?.used_by ?? [],
    format: asset.format,
    mime_type: mimeType(ext),
    width: asset.width || null,
    height: asset.height || null,
    aspect_ratio: aspectRatio(asset.width, asset.height),
    frame_count: asset.frames ?? 1,
    alpha: Boolean(asset.alpha),
    duration_ms: asset.durationMs ?? null,
    loop_behavior: loopBehavior,
    source: source ? 'Zeroera Asset' : 'project',
    source_sha256: source?.sha256 ?? null,
    source_bytes: source?.bytes ?? null,
    source_width: source?.width ?? null,
    source_height: source?.height ?? null,
    source_frame_count: source?.frames ?? null,
    source_loop: source?.loop ?? null,
    derivative: Boolean(source && source.sha256 !== asset.sha256),
    sha256: asset.sha256,
    bytes: asset.bytes,
    verification_status: asset.error ? 'failed' : 'verified',
    mapping_status: mappings.length ? 'mapped' : 'unmapped',
    mappings
  };
}).sort((a, b) => a.normalized_path.localeCompare(b.normalized_path));

// ------------------------------------------------------------------- reporting
const animated = images.filter((a) => a.animated);
const summary = {
  generatedAt: new Date().toISOString(),
  assetDirectory: rel(ASSET_DIR),
  sourceDirectory: SOURCE_DIR || null,
  totals: {
    assets: images.length + videos.length + other.length,
    images: images.length,
    animatedImages: animated.length,
    videos: videos.length,
    other: other.length,
    referencedPaths: referenced.size,
    missingReferences: missingRefs.length,
    duplicates: warnings.filter((w) => w.message.startsWith('duplicate of')).length,
    mappedAssets: manifest.filter((a) => a.mapping_status === 'mapped').length,
    unmappedAssets: manifest.filter((a) => a.mapping_status === 'unmapped').length,
    derivativeAssets: manifest.filter((a) => a.derivative).length,
    sourceAssets: sourceComparison.length,
    sourceDuplicates: sourceDuplicates.length,
    errors: errors.length,
    warnings: warnings.length
  },
  animations: animated.map((a) => ({
    file: a.file,
    format: a.format,
    width: a.width,
    height: a.height,
    frames: a.frames,
    loop: a.loop,
    durationMs: a.durationMs ?? null,
    bytes: a.bytes
  })),
  missingReferences: missingRefs,
  errors,
  warnings,
  sourceComparison,
  sourceDuplicates,
  assets: [...images, ...videos, ...other]
};

if (JSON_OUT) {
  const out = path.resolve(ROOT, JSON_OUT);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(summary, null, 2));
  console.log(`report written to ${rel(out)}`);
}
if (MANIFEST_OUT) {
  const out = path.resolve(ROOT, MANIFEST_OUT);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({
    generatedAt: summary.generatedAt,
    sourceDirectory: SOURCE_DIR || null,
    total: manifest.length,
    assets: manifest
  }, null, 2));
  console.log(`manifest written to ${rel(out)}`);
}

console.log(`assets scanned: ${summary.totals.assets}`);
console.log(`  images: ${summary.totals.images} (animated: ${summary.totals.animatedImages})`);
console.log(`  videos: ${summary.totals.videos}`);
console.log(`  referenced paths: ${summary.totals.referencedPaths}`);
console.log(`  mapped assets: ${summary.totals.mappedAssets}  unmapped: ${summary.totals.unmappedAssets}`);
console.log(`  errors: ${errors.length}  warnings: ${warnings.length}`);
for (const e of errors) console.log(`  ERROR ${e.file}: ${e.message}`);
for (const w of warnings) console.log(`  WARN  ${w.file || '(webp)'}: ${w.message}`);
if (sourceComparison.length) {
  const identical = sourceComparison.filter((s) => s.status === 'identical').length;
  const derived = sourceComparison.filter((s) => s.status === 'derived').length;
  const different = sourceComparison.filter((s) => s.status === 'different').length;
  const absent = sourceComparison.filter((s) => s.status === 'not_in_project').length;
  console.log(
    `source comparison: ${sourceComparison.length} files, ${identical} identical, ` +
    `${derived} derived, ${different} different, ${absent} not in project`
  );
}

process.exitCode = errors.length ? 1 : 0;
