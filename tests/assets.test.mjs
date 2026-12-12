import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const STATIC = path.join(ROOT, 'static');
const SPLASH = path.join(STATIC, 'assets', 'splash');
const NORMALIZED = path.join(ROOT, 'data', 'normalized');

const u16le = (buf, offset) => buf[offset] | (buf[offset + 1] << 8);
const u24le = (buf, offset) => buf[offset] | (buf[offset + 1] << 8) | (buf[offset + 2] << 16);
const u32be = (buf, offset) =>
  ((buf[offset] << 24) >>> 0) + (buf[offset + 1] << 16) + (buf[offset + 2] << 8) + buf[offset + 3];
const u32le = (buf, offset) =>
  buf[offset] + (buf[offset + 1] << 8) + (buf[offset + 2] << 16) + (buf[offset + 3] << 24);

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(NORMALIZED, name), 'utf8'));
}

function readAssetJson(name) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'assets', name), 'utf8'));
}

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function parseWebp(buf) {
  assert.equal(buf.toString('ascii', 0, 4), 'RIFF');
  assert.equal(buf.toString('ascii', 8, 12), 'WEBP');
  const declared = u32le(buf, 4) + 8;
  assert.ok(buf.length >= declared, `truncated RIFF payload (${buf.length} < ${declared})`);
  let offset = 12;
  let animated = false;
  let alpha = false;
  let frames = 0;
  let loop = null;
  let durationMs = 0;
  let width = 0;
  let height = 0;
  while (offset + 8 <= buf.length) {
    const fourcc = buf.toString('ascii', offset, offset + 4);
    const length = u32le(buf, offset + 4);
    const data = offset + 8;
    if (data + length > buf.length) throw new Error(`truncated ${fourcc} chunk in ${buf.length} byte file`);
    if (fourcc === 'VP8X' && length >= 10) {
      animated = Boolean(buf[data] & 0x02);
      alpha = Boolean(buf[data] & 0x10);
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
  return { animated, alpha, frames, loop, durationMs, width, height };
}

function assertPngComplete(file) {
  const buf = fs.readFileSync(file);
  assert.equal(buf.toString('hex', 0, 8), '89504e470d0a1a0a', `${file} is not a PNG`);
  const ihdrLength = u32be(buf, 8);
  assert.equal(buf.toString('ascii', 12, 16), 'IHDR', `${file} has no IHDR`);
  const width = u32be(buf, 16);
  const height = u32be(buf, 20);
  assert.ok(width > 0 && height > 0, `${file} has invalid dimensions`);
  assert.equal(buf.toString('ascii', buf.length - 8, buf.length - 4), 'IEND', `${file} is missing IEND`);
  assert.equal(ihdrLength, 13, `${file} has malformed IHDR length`);
}

function referencedAssetPaths() {
  const paths = new Set();
  for (const file of walk(NORMALIZED)) {
    if (!file.endsWith('.json')) continue;
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(/["'`](\/assets\/[^"'`\s?#]+)/g)) paths.add(match[1]);
  }
  return paths;
}

test('all referenced asset paths exist in static', () => {
  const refs = referencedAssetPaths();
  assert.ok(refs.size > 0, 'no asset references found; run npm run data:build');
  for (const ref of refs) {
    const target = path.join(STATIC, ref);
    assert.ok(fs.existsSync(target), `missing referenced asset ${ref}`);
  }
});

test('every registry splash image is complete and decodable', () => {
  const ignoreFile = path.join(ROOT, '.gitignore');
  if (fs.existsSync(ignoreFile)) {
    assert.doesNotMatch(
      fs.readFileSync(ignoreFile, 'utf8'),
      /static\/assets\/splash/,
      'splash assets must not be git-ignored; ignored files are missing from production builds'
    );
  }
  const registry = readAssetJson('splash-registry.json');
  assert.ok(registry.assets.length > 0, 'splash registry is empty');
  const seen = new Set();
  for (const entry of registry.assets) {
    assert.ok(entry.path.startsWith('/assets/'), `${entry.base} ${entry.scope}/${entry.mode} is not a local asset: ${entry.path}`);
    assert.doesNotMatch(entry.path, /^https?:|r2\.dev/, `remote URL leaked into the splash registry: ${entry.path}`);
    const key = `${entry.base}|${entry.scope}|${entry.mode}`;
    assert.ok(!seen.has(key), `duplicate splash registry slot ${key}`);
    seen.add(key);
    const file = path.join(STATIC, entry.path);
    assert.ok(fs.existsSync(file), `registry file is missing: ${entry.path}`);
    if (entry.format === 'PNG') assertPngComplete(file);
    else {
      const info = parseWebp(fs.readFileSync(file));
      assert.ok(info.width > 0 && info.height > 0, `${file} has no canvas dimensions`);
    }
  }
  // Files that still live in the legacy splash directory must stay readable.
  for (const file of walk(SPLASH).filter((item) => /\.(png|webp)$/i.test(item))) {
    if (file.endsWith('.png')) assertPngComplete(file);
    else {
      const info = parseWebp(fs.readFileSync(file));
      assert.ok(info.width > 0 && info.height > 0, `${file} has no canvas dimensions`);
    }
  }
});

test('every registry animation preserves frames, timing and infinite looping', () => {
  const registry = readAssetJson('splash-registry.json');
  const animated = registry.assets.filter((entry) => entry.format === 'Animated WebP');
  assert.ok(animated.length > 0, 'registry has no animated WebP entries');
  for (const entry of animated) {
    const file = path.join(STATIC, entry.path);
    const buf = fs.readFileSync(file);
    const info = parseWebp(buf);
    assert.equal(info.animated, true, `${file} is not animated`);
    assert.ok(info.frames > 1, `${file} has only ${info.frames} frame(s)`);
    assert.equal(info.frames, entry.frames, `${file} frame count differs from the registry`);
    assert.equal(info.loop, 0, `${file} loop metadata is ${info.loop}, expected 0 (infinite)`);
    assert.ok(info.durationMs > 0, `${file} has no frame duration metadata`);
    assert.equal(info.alpha, true, `${file} lost its alpha channel`);
    assert.equal(info.width, entry.width, `${file} width differs from the registry`);
    assert.equal(info.height, entry.height, `${file} height differs from the registry`);
    assert.equal(buf.length, entry.bytes, `${file} byte size differs from the registry`);
  }
});

test('splash assets map to the expected characters without duplicate identities', () => {
  const characters = readJson('characters.json');
  const tidemarks = readJson('tidemarks.json');
  const ids = [];
  for (const character of characters) {
    for (const key of ['animatedSrc', 'staticSrc', 'subAnimatedSrc', 'subStaticSrc']) {
      const src = character.assets?.[key];
      if (!src) continue;
      assert.ok(fs.existsSync(path.join(STATIC, src)), `${character.dataName} ${key} is missing: ${src}`);
      ids.push(src);
    }
  }
  for (const card of tidemarks) {
    for (const key of ['subAnimatedSrc', 'subStaticSrc']) {
      const src = card.assets?.[key];
      if (!src) continue;
      assert.ok(fs.existsSync(path.join(STATIC, src)), `${card.dataName} ${key} is missing: ${src}`);
    }
  }
  const axe = characters.find((character) => character.id === 5006);
  const registry = readAssetJson('splash-registry.json');
  const axeDynamic = registry.assets.find((entry) => entry.base === 'AXE' && entry.scope === 'character' && entry.mode === 'dynamic');
  const axeTideDynamic = registry.assets.find((entry) => entry.base === 'AXE' && entry.scope === 'tidemark' && entry.mode === 'dynamic');
  assert.equal(axe.assets.animatedSrc, axeDynamic.path);
  assert.equal(axe.assets.subAnimatedSrc, axeTideDynamic.path);
  assert.equal(new Set(ids).size, ids.length, 'duplicate splash path mapped to multiple heroes');
});

test('source assets, when supplied, are preserved or verified derivatives', { skip: !process.env.ZEROERA_ASSET_DIR }, () => {
  const sourceDir = process.env.ZEROERA_ASSET_DIR;
  const projectByBasename = new Map();
  for (const file of walk(STATIC)) projectByBasename.set(path.basename(file), file);
  for (const file of walk(sourceDir)) {
    const local = projectByBasename.get(path.basename(file));
    if (!local) continue;
    const sourceBuf = fs.readFileSync(file);
    const localBuf = fs.readFileSync(local);
    const sourceHash = crypto.createHash('sha256').update(sourceBuf).digest('hex');
    const localHash = crypto.createHash('sha256').update(localBuf).digest('hex');
    if (sourceHash === localHash) continue;
    assert.ok(file.endsWith('.webp'), `${path.basename(file)} differs from the original but is not an animated WebP derivative`);
    const source = parseWebp(sourceBuf);
    const target = parseWebp(localBuf);
    assert.equal(target.frames, source.frames, `${path.basename(file)} frame count changed`);
    assert.equal(target.loop, 0, `${path.basename(file)} loop metadata changed`);
    assert.equal(target.durationMs, source.durationMs, `${path.basename(file)} duration changed`);
    assert.equal(target.alpha, true, `${path.basename(file)} lost alpha`);
    assert.ok(target.width <= 480, `${path.basename(file)} exceeds the derivative width budget`);
    assert.ok(localBuf.length < sourceBuf.length, `${path.basename(file)} is not smaller than the source`);
  }
});
