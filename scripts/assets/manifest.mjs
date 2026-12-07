#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

import {
  INVENTORY_PATH,
  MANIFEST_PATH,
  PUBLIC_BASE_URL,
  ROOT,
  readJson,
  writeJson
} from './lib.mjs';

const inventory = readJson(INVENTORY_PATH);
const checkOnly = process.argv.includes('--check');
const uploadStatePath = path.join(ROOT, '.runtime', 'r2-upload-state.json');
const uploadState = fs.existsSync(uploadStatePath) ? readJson(uploadStatePath) : {};

const bySha = new Map();
for (const record of inventory.assets) {
  if (!bySha.has(record.sha256)) bySha.set(record.sha256, []);
  bySha.get(record.sha256).push(record);
}

const assets = [];
for (const [sha, records] of bySha) {
  records.sort((a, b) => {
    const aEligible = a.upload_eligible ? 0 : 1;
    const bEligible = b.upload_eligible ? 0 : 1;
    return aEligible - bEligible || a.original_path.localeCompare(b.original_path);
  });
  const record = records[0];
  assets.push({
    asset_id: record.asset_id,
    object_key: record.object_key,
    public_url: record.public_url,
    original_filename: record.filename,
    sha256: sha,
    mime_type: record.mime_type,
    width: record.width,
    height: record.height,
    file_size: record.file_size,
    entity_id: record.entity?.id ?? null,
    entity_kind: record.entity?.kind ?? null,
    category: record.category,
    category_group: record.category_group,
    confidence: record.confidence,
    source_record_id: record.source_record_id,
    source_origin: record.source_origin,
    duplicate_source_count: records.length - 1,
    upload_eligible: record.upload_eligible,
    upload_status:
      uploadState[record.object_key]?.status === 'verified' &&
      uploadState[record.object_key]?.sha256 === sha
        ? 'verified'
        : 'pending',
    version: 1
  });
}
assets.sort((a, b) => a.object_key.localeCompare(b.object_key));

const categories = {};
for (const asset of assets) {
  categories[asset.category] ??= 0;
  categories[asset.category] += 1;
}

const manifest = {
  schema_version: 1,
  generated_at: new Date().toISOString(),
  storage_provider: 'cloudflare-r2',
  bucket: 'zeroera-assets',
  base_url: PUBLIC_BASE_URL,
  total_assets: assets.length,
  verified_assets: assets.filter((asset) => asset.upload_status === 'verified').length,
  categories,
  assets
};

const errors = [];
const ids = new Set();
const keys = new Set();
for (const [index, asset] of manifest.assets.entries()) {
  if (!/^asset-[a-f0-9]{16}$/.test(asset.asset_id)) errors.push(`assets[${index}].asset_id`);
  if (ids.has(asset.asset_id)) errors.push(`duplicate asset_id ${asset.asset_id}`);
  ids.add(asset.asset_id);
  if (
    !/^[A-Za-z0-9][A-Za-z0-9._/-]*\.[A-Za-z0-9]+$/.test(asset.object_key) ||
    asset.object_key.startsWith('/') ||
    asset.object_key.split('/').includes('..')
  ) {
    errors.push(`assets[${index}].object_key`);
  }
  if (keys.has(asset.object_key)) errors.push(`duplicate object_key ${asset.object_key}`);
  keys.add(asset.object_key);
  if (!/^[a-f0-9]{64}$/.test(asset.sha256)) errors.push(`assets[${index}].sha256`);
  if (!asset.public_url.startsWith(`${manifest.base_url.replace(/\/+$/, '')}/`)) {
    errors.push(`assets[${index}].public_url`);
  }
  if (!asset.mime_type.startsWith('image/')) errors.push(`assets[${index}].mime_type`);
  if (!Number.isInteger(asset.file_size) || asset.file_size <= 0) errors.push(`assets[${index}].file_size`);
  if (!['pending', 'verified', 'failed'].includes(asset.upload_status)) errors.push(`assets[${index}].upload_status`);
}

if (errors.length) {
  console.error(JSON.stringify({ valid: false, errors: errors.slice(0, 40) }, null, 2));
  process.exit(1);
}

if (!checkOnly) writeJson(MANIFEST_PATH, manifest);
console.log(
  JSON.stringify(
    {
      valid: true,
      manifest: path.relative(ROOT, MANIFEST_PATH),
      totalAssets: manifest.total_assets,
      verifiedAssets: manifest.verified_assets,
      categories
    },
    null,
    2
  )
);
