import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  CATEGORIES_PATH,
  INVENTORY_PATH,
  MANIFEST_PATH,
  classifyAsset,
  imageMetadata,
  objectKey,
  readJson
} from '../scripts/assets/lib.mjs';
import { signRequest } from '../scripts/assets/r2-sync.mjs';

test('image metadata parses project-relevant formats', () => {
  const png = Buffer.alloc(32);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
  png.writeUInt32BE(320, 16);
  png.writeUInt32BE(480, 20);
  assert.deepEqual(imageMetadata(png, '.png'), { format: 'PNG', width: 320, height: 480, frames: 1 });

  const gif = Buffer.alloc(13);
  gif.write('GIF89a', 0, 'ascii');
  gif.writeUInt16LE(64, 6);
  gif.writeUInt16LE(32, 8);
  assert.equal(imageMetadata(gif, '.gif').width, 64);
  assert.equal(imageMetadata(gif, '.gif').height, 32);

  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 34"></svg>');
  assert.deepEqual(imageMetadata(svg, '.svg'), { format: 'SVG', width: 12, height: 34, frames: 1 });
});

test('classification separates characters, tidemarks, and quarantine', () => {
  const hints = {
    heroByBase: new Map([
      ['andoni', { id: 3006, name: 'Andoni' }],
      ['serval', { id: 4001, name: 'Serval' }]
    ]),
    subCardByHero: new Map([[3006, { ID: 300301 }]])
  };
  const character = classifyAsset(
    { path: '/assets/Andoni_idle.webp', origin: 'approved-game-source' },
    hints
  );
  assert.equal(character.category, 'characters/splash');
  assert.equal(character.entity.id, 3006);
  assert.equal(character.confidence, 'high');

  const tidemark = classifyAsset(
    { path: '/assets/AndoniSub1_FullArt-T.png', origin: 'approved-game-source' },
    hints
  );
  assert.equal(tidemark.category, 'tidemark/splash');
  assert.equal(tidemark.entity.kind, 'tidemark');
  assert.equal(tidemark.entity.id, 300301);

  const quarantine = classifyAsset(
    { path: '/assets/Preview_Tyr.png', origin: 'approved-game-source' },
    hints
  );
  assert.equal(quarantine.category, 'misc/quarantine');
  assert.equal(quarantine.uploadEligible, false);
});

test('object keys are content-addressed and collision-resistant', () => {
  const base = {
    filename: 'Andoni_idle.webp',
    extension: '.webp',
    sha256: 'a'.repeat(64),
    category: 'characters/splash',
    entity: { kind: 'character', id: 3006 }
  };
  const one = objectKey(base);
  const two = objectKey({ ...base, sha256: 'b'.repeat(64) });
  assert.notEqual(one, two);
  assert.match(one, /^characters\/splash\/3006\/aaaaaaaaaaaa-Andoni_idle\.webp$/);
});

test('SigV4 helper signs headers without leaking the secret', () => {
  const secret = 'TESTSECRETKEY';
  const result = signRequest({
    method: 'PUT',
    url: 'https://example.r2.cloudflarestorage.com/zeroera-assets/characters/splash/test.webp',
    headers: { 'content-type': 'image/webp', 'x-amz-meta-sha256': 'a'.repeat(64) },
    payloadHash: 'a'.repeat(64),
    accessKeyId: 'TESTACCESSKEY',
    secretAccessKey: secret,
    now: new Date('2026-12-07T00:00:00Z')
  });
  assert.match(result.authorization, /^AWS4-HMAC-SHA256 Credential=TESTACCESSKEY\//);
  assert.match(result.authorization, /SignedHeaders=.*host/);
  assert.equal(JSON.stringify(result).includes(secret), false);
  const repeat = signRequest({
    method: 'PUT',
    url: 'https://example.r2.cloudflarestorage.com/zeroera-assets/characters/splash/test.webp',
    headers: { 'content-type': 'image/webp', 'x-amz-meta-sha256': 'a'.repeat(64) },
    payloadHash: 'a'.repeat(64),
    accessKeyId: 'TESTACCESSKEY',
    secretAccessKey: secret,
    now: new Date('2026-12-07T00:00:00Z')
  });
  assert.equal(result.authorization, repeat.authorization);
});

test('generated inventory, categories, and manifest are internally consistent', () => {
  for (const file of [INVENTORY_PATH, CATEGORIES_PATH, MANIFEST_PATH]) {
    assert.ok(fs.existsSync(file), `${path.basename(file)} must exist`);
  }
  const inventory = readJson(INVENTORY_PATH);
  const categories = readJson(CATEGORIES_PATH);
  const manifest = readJson(MANIFEST_PATH);
  assert.equal(inventory.totals.discovered_files, 67);
  assert.equal(inventory.totals.unique_contents, 65);
  assert.equal(categories.totals.unique_assets, 65);
  assert.equal(manifest.schema_version, 1);
  assert.equal(manifest.total_assets, 65);
  assert.equal(new Set(manifest.assets.map((asset) => asset.object_key)).size, 65);
  assert.equal(manifest.verified_assets, 0);
});
