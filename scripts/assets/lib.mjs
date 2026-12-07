import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const MANIFEST_PATH = path.join(ROOT, 'static', 'data', 'assets', 'asset-manifest.json');
export const INVENTORY_PATH = path.join(ROOT, 'data', 'assets', 'asset-inventory.json');
export const CATEGORIES_PATH = path.join(ROOT, 'data', 'assets', 'asset-categories.json');
export const REPORT_PATH = path.join(ROOT, 'data', 'assets', 'asset-inventory-report.md');
export const ALLOWLIST_PATH = path.join(ROOT, 'data', 'assets', 'source-allowlist.json');
export const PUBLIC_BASE_URL =
  process.env.R2_PUBLIC_BASE_URL ?? 'https://pub-c8b63c2a5d9646dbafb27caeb7e4dccc.r2.dev';

const MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff'
};

export function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function mimeType(extension) {
  return MIME[extension.toLowerCase()] ?? 'application/octet-stream';
}

export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function loadAllowlist() {
  return readJson(ALLOWLIST_PATH);
}

function excluded(entry, allowlist) {
  const name = entry.name.toLowerCase();
  if (entry.isDirectory() && allowlist.excludedDirectoryNames.map((item) => item.toLowerCase()).includes(name)) {
    return true;
  }
  if (entry.isFile() && allowlist.excludedFileNames.map((item) => item.toLowerCase()).includes(name)) {
    return true;
  }
  const extension = path.extname(name);
  return entry.isFile() && allowlist.excludedExtensions.includes(extension);
}

export function walkApproved(allowlist = loadAllowlist()) {
  const files = [];
  const roots = [];
  for (const directory of allowlist.directories) {
    const root = path.isAbsolute(directory.path) ? directory.path : path.resolve(ROOT, directory.path);
    roots.push({ ...directory, resolvedPath: root });
    if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) continue;
    const stack = [root];
    while (stack.length) {
      const current = stack.pop();
      const entries = fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        if (excluded(entry, allowlist)) continue;
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) {
          if (directory.recursive) stack.push(full);
        } else if (entry.isFile()) {
          const extension = path.extname(entry.name).toLowerCase();
          if (allowlist.imageExtensions.includes(extension)) {
            files.push({ sourceId: directory.id, origin: directory.origin, path: full });
          }
        }
      }
    }
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { files, roots };
}

function u16le(buffer, offset) {
  return buffer[offset] | (buffer[offset + 1] << 8);
}
function u16be(buffer, offset) {
  return (buffer[offset] << 8) | buffer[offset + 1];
}
function u24le(buffer, offset) {
  return buffer[offset] | (buffer[offset + 1] << 8) | (buffer[offset + 2] << 16);
}
function u32be(buffer, offset) {
  return buffer.readUInt32BE(offset);
}
function u32le(buffer, offset) {
  return buffer.readUInt32LE(offset);
}

export function imageMetadata(buffer, extension) {
  const ext = extension.toLowerCase();
  if (ext === '.png' && buffer.length >= 24 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    let frames = 1;
    let offset = 8;
    while (offset + 12 <= buffer.length) {
      const length = u32be(buffer, offset);
      const type = buffer.toString('ascii', offset + 4, offset + 8);
      if (type === 'acTL' && length >= 8) frames = u32be(buffer, offset + 8);
      if (type === 'IEND') break;
      offset += 12 + length;
    }
    return { format: frames > 1 ? 'APNG' : 'PNG', width: u32be(buffer, 16), height: u32be(buffer, 20), frames };
  }

  if (ext === '.gif' && buffer.length >= 10 && buffer.toString('ascii', 0, 3) === 'GIF') {
    return { format: 'GIF', width: u16le(buffer, 6), height: u16le(buffer, 8), frames: null };
  }

  if ((ext === '.jpg' || ext === '.jpeg') && buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buffer[offset + 1];
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
        return {
          format: 'JPEG',
          width: u16be(buffer, offset + 7),
          height: u16be(buffer, offset + 5),
          frames: 1
        };
      }
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
      } else {
        offset += 2 + u16be(buffer, offset + 2);
      }
    }
  }

  if (ext === '.webp' && buffer.length >= 16 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    let offset = 12;
    let width = 0;
    let height = 0;
    let animated = false;
    let frames = 0;
    while (offset + 8 <= buffer.length) {
      const fourcc = buffer.toString('ascii', offset, offset + 4);
      const length = u32le(buffer, offset + 4);
      const data = offset + 8;
      if (data + length > buffer.length) break;
      if (fourcc === 'VP8X' && length >= 10) {
        animated = (buffer[data] & 0x02) !== 0;
        width = u24le(buffer, data + 4) + 1;
        height = u24le(buffer, data + 7) + 1;
      } else if (fourcc === 'VP8 ' && length >= 10 && !width) {
        width = u16le(buffer, data + 6) & 0x3fff;
        height = u16le(buffer, data + 8) & 0x3fff;
      } else if (fourcc === 'VP8L' && length >= 5 && !width) {
        const bits = u32le(buffer, data + 1);
        width = (bits & 0x3fff) + 1;
        height = ((bits >> 14) & 0x3fff) + 1;
      } else if (fourcc === 'ANMF') {
        frames += 1;
      }
      offset = data + length + (length % 2);
    }
    return { format: animated ? 'Animated WebP' : 'WebP', width, height, frames: animated ? frames : 1 };
  }

  if (ext === '.bmp' && buffer.length >= 26 && buffer.toString('ascii', 0, 2) === 'BM') {
    return { format: 'BMP', width: Math.abs(buffer.readInt32LE(18)), height: Math.abs(buffer.readInt32LE(22)), frames: 1 };
  }

  if (ext === '.svg') {
    const text = buffer.toString('utf8');
    const tag = text.slice(text.indexOf('<svg'), text.indexOf('>', text.indexOf('<svg')) + 1);
    const attr = (name) => tag.match(new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, 'i'))?.[1] ?? '';
    const numeric = (value) => {
      const match = value.match(/^[0-9.]+/);
      return match ? Math.round(Number(match[0])) : null;
    };
    let width = numeric(attr('width'));
    let height = numeric(attr('height'));
    const viewBox = attr('viewBox').split(/[\s,]+/).map(Number);
    if ((!width || !height) && viewBox.length === 4) {
      width = width || Math.round(viewBox[2]);
      height = height || Math.round(viewBox[3]);
    }
    return { format: 'SVG', width, height, frames: 1 };
  }

  return { format: ext.replace('.', '').toUpperCase() || 'UNKNOWN', width: null, height: null, frames: null };
}

export function loadEntityHints() {
  const heroFile = path.join(ROOT, 'data/source/game-tables/ScarletTide-ZeroEra-GameTables/Hero.json');
  const subCardFile = path.join(ROOT, 'data/source/game-tables/ScarletTide-ZeroEra-GameTables/SubCard.json');
  const heroes = fs.existsSync(heroFile) ? readJson(heroFile) : [];
  const subCards = fs.existsSync(subCardFile) ? readJson(subCardFile) : [];
  const heroByBase = new Map();
  for (const hero of heroes) {
    const base = String(hero.DataName ?? '').replace(/_Data$/i, '').toLowerCase();
    if (base) heroByBase.set(base, { id: hero.ID, name: hero.NameEng ?? hero.Comment ?? base });
  }
  const subCardByHero = new Map();
  for (const card of subCards) {
    if (!subCardByHero.has(card.HeroID)) subCardByHero.set(card.HeroID, card);
  }
  return { heroByBase, subCardByHero };
}

function baseName(filename) {
  return filename
    .replace(/Sub1_/i, '_')
    .replace(/_(idle|FullArt-T).*$/i, '')
    .replace(/\.(png|jpe?g|webp|gif|svg|bmp|tiff?)$/i, '');
}

export function classifyAsset(file, hints) {
  const filename = path.basename(file.path);
  const extension = path.extname(filename).toLowerCase();
  const base = baseName(filename);
  const hero = hints.heroByBase.get(base.toLowerCase());
  const isTidemark = /Sub1_/i.test(filename);
  const isPreviewOrReserve = /^(Preview_|Chonglan_|LuWuyuan_)/i.test(filename);

  if (isPreviewOrReserve || (!hero && file.origin === 'approved-game-source')) {
    return {
      category: 'misc/quarantine',
      categoryGroup: 'misc',
      subcategory: 'quarantine',
      confidence: 'low',
      entity: null,
      uploadEligible: false,
      reason: 'Reserve/preview render or filename does not resolve to a playable Hero row'
    };
  }

  if (hero) {
    const subCard = hints.subCardByHero.get(hero.id);
    if (isTidemark) {
      return {
        category: 'tidemark/splash',
        categoryGroup: 'tidemark',
        subcategory: 'splash',
        confidence: 'high',
        entity: { kind: 'tidemark', id: subCard?.ID ?? hero.id, name: hero.name },
        uploadEligible: true,
        reason: 'Filename matches a Hero base and Sub1 naming convention'
      };
    }
    return {
      category: 'characters/splash',
      categoryGroup: 'characters',
      subcategory: 'splash',
      confidence: 'high',
      entity: { kind: 'character', id: hero.id, name: hero.name },
      uploadEligible: true,
      reason: 'Filename matches a Hero DataName'
    };
  }

  if (filename === 'favicon.svg') {
    return {
      category: 'misc/branding',
      categoryGroup: 'misc',
      subcategory: 'branding',
      confidence: 'high',
      entity: null,
      uploadEligible: false,
      reason: 'Site-critical local favicon; keep at the application root'
    };
  }

  return {
    category: extension === '.svg' ? 'backgrounds' : 'misc/unclassified',
    categoryGroup: extension === '.svg' ? 'backgrounds' : 'misc',
    subcategory: extension === '.svg' ? 'vector' : 'unclassified',
    confidence: 'low',
    entity: null,
    uploadEligible: false,
    reason: 'No verified metadata or naming convention'
  };
}

export function objectKey(record) {
  const safe = path
    .basename(record.filename, record.extension)
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'asset';
  const entity = record.entity?.id ? String(record.entity.id) : 'unresolved';
  return `${record.category}/${entity}/${record.sha256.slice(0, 12)}-${safe}${record.extension}`;
}

export function referenceIndex(filenames) {
  const wanted = new Map(filenames.map((filename) => [filename, new Set()]));
  const roots = ['src', 'scripts', 'docs', 'tests', 'data/crowdin'];
  const rootFiles = ['README.md', 'PROGRESS.md', 'package.json', 'crowdin.yml'];
  const candidates = rootFiles.map((file) => path.join(ROOT, file));
  const stack = roots.map((dir) => path.join(ROOT, dir)).filter((dir) => fs.existsSync(dir));
  while (stack.length) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (!['node_modules', '.git', '.runtime', 'build', '.svelte-kit', 'target'].includes(entry.name)) stack.push(full);
      } else if (entry.isFile()) {
        candidates.push(full);
      }
    }
  }
  for (const file of candidates) {
    let text;
    try {
      if (fs.statSync(file).size > 2_000_000) continue;
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    for (const [filename, references] of wanted) {
      if (text.includes(filename)) references.add(path.relative(ROOT, file));
    }
  }
  return Object.fromEntries([...wanted].map(([filename, references]) => [filename, [...references].sort()]));
}
