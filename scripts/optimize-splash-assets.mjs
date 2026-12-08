#!/usr/bin/env node
/**
 * Generate display-sized, deployment-safe derivatives of the original animated
 * ZeroERA splash art. Originals in the source folder are never modified.
 *
 * Every derivative is checked for:
 * - identical frame count
 * - identical total animation duration
 * - infinite loop metadata
 * - preserved alpha channel
 * - a byte size below the static-host per-file limit
 *
 * Usage:
 *   node scripts/optimize-splash-assets.mjs --source "/path/to/Zeroera Asset"
 *   node scripts/optimize-splash-assets.mjs --source "..." --apply
 *
 * Without --apply the derivatives are written to .asset-cache/splash-optimized.
 * With --apply they replace the web copies in static/assets/splash, while the
 * originals remain in the source folder. Requires ffmpeg with libwebp_anim.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPLASH_DIR = path.join(ROOT, 'static', 'assets', 'splash');
const args = process.argv.slice(2);
function argValue(name) {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : null;
}
const sourceDir = argValue('--source') || process.env.ZEROERA_ASSET_DIR || null;
const outDir = path.resolve(ROOT, argValue('--out') || path.join('.asset-cache', 'splash-optimized'));
const apply = args.includes('--apply');
const maxWidth = Number(argValue('--max-width') || 480);
const startQuality = Number(argValue('--quality') || 80);
const maxBytes = Number(argValue('--max-bytes') || 10 * 1024 * 1024);

if (!sourceDir) {
  console.error('Missing --source (or ZEROERA_ASSET_DIR); originals must be supplied explicitly.');
  process.exit(2);
}
if (!fs.existsSync(sourceDir)) {
  console.error(`Source directory does not exist: ${sourceDir}`);
  process.exit(2);
}
try {
  execFileSync('ffmpeg', ['-hide_banner', '-version'], { stdio: 'ignore' });
} catch {
  console.error('ffmpeg is required (with libwebp_anim support).');
  process.exit(2);
}

const u16le = (buf, offset) => buf[offset] | (buf[offset + 1] << 8);
const u24le = (buf, offset) => buf[offset] | (buf[offset + 1] << 8) | (buf[offset + 2] << 16);
const u32le = (buf, offset) =>
  buf[offset] + (buf[offset + 1] << 8) + (buf[offset + 2] << 16) + (buf[offset + 3] << 24);

function parseWebp(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') {
    throw new Error('not a WebP file');
  }
  let offset = 12;
  let animated = false;
  let alpha = false;
  let loop = null;
  let frames = 0;
  let durationMs = 0;
  let width = 0;
  let height = 0;
  while (offset + 8 <= buf.length) {
    const fourcc = buf.toString('ascii', offset, offset + 4);
    const length = u32le(buf, offset + 4);
    const data = offset + 8;
    if (data + length > buf.length) throw new Error(`truncated ${fourcc} chunk`);
    if (fourcc === 'VP8X' && length >= 10) {
      const flags = buf[data];
      animated = Boolean(flags & 0x02);
      alpha = Boolean(flags & 0x10);
      width = u24le(buf, data + 4) + 1;
      height = u24le(buf, data + 7) + 1;
    } else if (fourcc === 'ANIM' && length >= 6) {
      loop = u16le(buf, data + 4);
    } else if (fourcc === 'ANMF') {
      frames += 1;
      if (length >= 15) durationMs += u24le(buf, data + 12);
    }
    offset = data + length + (length % 2);
  }
  return { animated, alpha, loop, frames, durationMs, width, height, bytes: buf.length };
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function generate(file, destination, quality) {
  const args = [
    '-hide_banner',
    '-loglevel', 'error',
    '-y',
    '-i', file,
    '-vf', `scale='min(${maxWidth},iw)':-2:flags=lanczos`,
    '-c:v', 'libwebp_anim',
    '-lossless', '0',
    '-q:v', String(quality),
    '-compression_level', '3',
    '-pix_fmt', 'yuva420p',
    '-loop', '0',
    '-an',
    destination
  ];
  execFileSync('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
}

function verify(source, target, file) {
  if (target.frames !== source.frames) {
    throw new Error(`${file}: frame count ${target.frames} != ${source.frames}`);
  }
  if (target.loop !== 0) {
    throw new Error(`${file}: loop metadata is ${target.loop}, expected 0`);
  }
  if (target.durationMs !== source.durationMs) {
    throw new Error(`${file}: duration ${target.durationMs}ms != ${source.durationMs}ms`);
  }
  if (source.alpha && !target.alpha) {
    throw new Error(`${file}: alpha channel was lost`);
  }
  if (target.width > maxWidth) {
    throw new Error(`${file}: width ${target.width} exceeds ${maxWidth}px`);
  }
}

fs.mkdirSync(outDir, { recursive: true });
const all = fs.readdirSync(sourceDir);
const sourceFiles = all
  .filter((name) => name.endsWith('.webp'))
  .filter((name) => {
    const duplicate = name.match(/^(.*)-\d+\.webp$/i);
    return !(duplicate && all.includes(`${duplicate[1]}.webp`));
  })
  .sort();

const results = [];
for (const name of sourceFiles) {
  const sourceFile = path.join(sourceDir, name);
  const outputFile = path.join(outDir, name);
  const sourceBuf = fs.readFileSync(sourceFile);
  const source = parseWebp(sourceBuf);
  if (!source.animated) {
    console.log(`skip ${name}: not animated`);
    continue;
  }

  const passthrough = source.width <= maxWidth && sourceBuf.length <= 6 * 1024 * 1024;
  if (passthrough) {
    fs.copyFileSync(sourceFile, outputFile);
    results.push({
      file: name,
      derivative: false,
      quality: null,
      source: { ...source, sha256: sha256(sourceBuf) },
      target: { ...source, sha256: sha256(sourceBuf) }
    });
    console.log(`keep ${name} (${source.width}x${source.height}, ${source.frames}f, ${(source.bytes / 1048576).toFixed(1)}MB)`);
    continue;
  }

  let quality = startQuality;
  let target;
  for (;;) {
    generate(sourceFile, outputFile, quality);
    const targetBuf = fs.readFileSync(outputFile);
    target = { ...parseWebp(targetBuf), sha256: sha256(targetBuf) };
    verify(source, target, name);
    if (target.bytes <= maxBytes || quality <= 50) break;
    quality -= 5;
  }
  if (target.bytes > maxBytes) {
    throw new Error(`${name}: ${(target.bytes / 1048576).toFixed(1)}MB still exceeds ${(maxBytes / 1048576).toFixed(1)}MB`);
  }
  results.push({
    file: name,
    derivative: true,
    quality,
    source: { ...source, sha256: sha256(sourceBuf) },
    target
  });
  console.log(
    `make ${name}: ${source.width}x${source.height} -> ${target.width}x${target.height}, ` +
    `${(source.bytes / 1048576).toFixed(1)}MB -> ${(target.bytes / 1048576).toFixed(1)}MB, ` +
    `${target.frames}f/${target.durationMs}ms, q${quality}, alpha=${target.alpha}`
  );
}

const report = {
  generatedAt: new Date().toISOString(),
  sourceDirectory: path.resolve(sourceDir),
  outputDirectory: path.relative(ROOT, outDir).split(path.sep).join('/'),
  applied: apply,
  maxWidth,
  maxBytes,
  files: results
};
fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(report, null, 2));

if (apply) {
  fs.mkdirSync(SPLASH_DIR, { recursive: true });
  for (const result of results) {
    fs.copyFileSync(path.join(outDir, result.file), path.join(SPLASH_DIR, result.file));
  }
  const docs = path.join(ROOT, 'docs', 'asset-derivatives.json');
  fs.mkdirSync(path.dirname(docs), { recursive: true });
  fs.writeFileSync(docs, JSON.stringify(report, null, 2));
  console.log(`applied ${results.length} derivatives to static/assets/splash`);
  console.log(`derivative manifest written to ${path.relative(ROOT, docs)}`);
} else {
  console.log(`derivatives written to ${path.relative(ROOT, outDir)} (re-run with --apply to install)`);
}
