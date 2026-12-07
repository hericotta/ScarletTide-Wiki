#!/usr/bin/env node
import path from 'node:path';

import { CATEGORIES_PATH, INVENTORY_PATH, ROOT, readJson, writeJson } from './lib.mjs';

const inventory = readJson(INVENTORY_PATH);
const unique = new Map();
for (const record of inventory.assets) {
  if (!unique.has(record.sha256)) unique.set(record.sha256, record);
}

const categories = {};
for (const record of unique.values()) {
  const entry = (categories[record.category] ??= {
    assets: 0,
    eligible: 0,
    bytes: 0,
    confidence: { high: 0, medium: 0, low: 0 },
    entities: {}
  });
  entry.assets += 1;
  entry.bytes += record.file_size;
  entry.confidence[record.confidence] += 1;
  if (record.upload_eligible) entry.eligible += 1;
  if (record.entity) {
    const key = `${record.entity.kind}:${record.entity.id}`;
    entry.entities[key] = record.entity.name;
  }
}

const result = {
  schema_version: 1,
  generated_at: new Date().toISOString(),
  source_inventory: path.relative(ROOT, INVENTORY_PATH),
  classification_rules: [
    'Hero DataName match -> characters/splash',
    'Hero DataName plus Sub1 naming convention -> tidemark/splash',
    'Project copy differing from the approved source -> medium confidence, not eligible until reviewed',
    'Unresolved reserve/preview render -> misc/quarantine, not eligible',
    'Site-critical favicon -> misc/branding, local-only'
  ],
  totals: {
    unique_assets: unique.size,
    eligible: [...unique.values()].filter((record) => record.upload_eligible).length,
    quarantined: [...unique.values()].filter((record) => record.category === 'misc/quarantine').length,
    unclassified: [...unique.values()].filter((record) => record.category === 'misc/unclassified').length
  },
  categories
};

writeJson(CATEGORIES_PATH, result);
console.log(JSON.stringify({ categories: path.relative(ROOT, CATEGORIES_PATH), totals: result.totals }, null, 2));
