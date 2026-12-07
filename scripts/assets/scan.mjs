#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

import {
  INVENTORY_PATH,
  PUBLIC_BASE_URL,
  REPORT_PATH,
  ROOT,
  classifyAsset,
  imageMetadata,
  loadAllowlist,
  loadEntityHints,
  mimeType,
  objectKey,
  referenceIndex,
  sha256,
  walkApproved,
  writeJson
} from './lib.mjs';

const allowlist = loadAllowlist();
const { files, roots } = walkApproved(allowlist);
const hints = loadEntityHints();
const references = referenceIndex(files.map((file) => path.basename(file.path)));

const records = [];
for (const file of files) {
  const buffer = fs.readFileSync(file.path);
  const extension = path.extname(file.path).toLowerCase();
  const metadata = imageMetadata(buffer, extension);
  const classification = classifyAsset(file, hints);
  const relative = path.relative(ROOT, file.path);
  const record = {
    source_record_id: `src-${sha256(Buffer.from(file.path)).slice(0, 16)}`,
    asset_id: `asset-${sha256(buffer).slice(0, 16)}`,
    source_id: file.sourceId,
    source_origin: file.origin,
    original_path: file.path,
    project_relative_path: relative.startsWith('..') ? null : relative,
    filename: path.basename(file.path),
    extension,
    mime_type: mimeType(extension),
    file_size: buffer.length,
    width: metadata.width,
    height: metadata.height,
    format: metadata.format,
    frames: metadata.frames,
    sha256: sha256(buffer),
    category: classification.category,
    category_group: classification.categoryGroup,
    subcategory: classification.subcategory,
    confidence: classification.confidence,
    entity: classification.entity,
    existing_references: references[path.basename(file.path)] ?? [],
    classification_reason: classification.reason,
    upload_eligible: classification.uploadEligible,
    duplicate_of: null,
    duplicate_paths: []
  };
  record.object_key = objectKey(record);
  record.public_url = `${PUBLIC_BASE_URL.replace(/\/+$/, '')}/${record.object_key}`;
  records.push(record);
}

// Project copies are not assumed to equal the approved source originals. The
// linked worktree can contain older derivatives or omit untracked files.
const sourceByName = new Map(
  records
    .filter((record) => record.source_origin === 'approved-game-source')
    .map((record) => [record.filename, record])
);
for (const record of records) {
  if (record.source_origin !== 'project' || record.category_group === 'misc') continue;
  const source = sourceByName.get(record.filename);
  if (!source) {
    record.confidence = 'medium';
    record.upload_eligible = false;
    record.classification_reason += '; no matching approved source filename, verify before upload';
  } else if (source.sha256 !== record.sha256) {
    record.confidence = 'medium';
    record.upload_eligible = false;
    record.classification_reason += '; project copy differs from the approved source asset, verify before upload';
  }
}

const bySha = new Map();
for (const record of records) {
  if (!bySha.has(record.sha256)) bySha.set(record.sha256, []);
  bySha.get(record.sha256).push(record);
}
for (const group of bySha.values()) {
  if (group.length < 2) continue;
  group.sort((a, b) => {
    const aProject = a.project_relative_path ? 0 : 1;
    const bProject = b.project_relative_path ? 0 : 1;
    return aProject - bProject || a.original_path.localeCompare(b.original_path);
  });
  const canonical = group[0];
  canonical.duplicate_paths = group.slice(1).map((item) => item.original_path);
  for (const duplicate of group.slice(1)) duplicate.duplicate_of = canonical.original_path;
}

const unique = [...bySha.values()].map((group) => group[0]);
const eligible = unique.filter((record) => record.upload_eligible);
const categories = {};
for (const record of unique) {
  categories[record.category] ??= { assets: 0, eligible: 0, bytes: 0 };
  categories[record.category].assets += 1;
  categories[record.category].bytes += record.file_size;
  if (record.upload_eligible) categories[record.category].eligible += 1;
}

const inventory = {
  schema_version: 1,
  generated_at: new Date().toISOString(),
  project_root: ROOT,
  public_base_url: PUBLIC_BASE_URL,
  allowlist: {
    directories: roots.map((root) => ({
      id: root.id,
      path: root.path,
      resolved_path: root.resolvedPath,
      origin: root.origin,
      recursive: root.recursive
    })),
    excluded_directory_names: allowlist.excludedDirectoryNames,
    excluded_file_names: allowlist.excludedFileNames,
    excluded_extensions: allowlist.excludedExtensions
  },
  totals: {
    discovered_files: records.length,
    unique_contents: unique.length,
    duplicate_files: records.length - unique.length,
    eligible_files: eligible.length,
    total_bytes: records.reduce((sum, record) => sum + record.file_size, 0),
    unique_bytes: unique.reduce((sum, record) => sum + record.file_size, 0),
    eligible_bytes: eligible.reduce((sum, record) => sum + record.file_size, 0),
    by_confidence: {
      high: unique.filter((record) => record.confidence === 'high').length,
      medium: unique.filter((record) => record.confidence === 'medium').length,
      low: unique.filter((record) => record.confidence === 'low').length
    },
    by_category: categories
  },
  assets: records
};

writeJson(INVENTORY_PATH, inventory);

const lines = [
  '# ZeroERA asset inventory',
  '',
  `Generated: ${inventory.generated_at}`,
  `Project root: \`${ROOT}\``,
  `R2 public base URL: \`${PUBLIC_BASE_URL}\``,
  '',
  '## Allowlisted source directories',
  '',
  ...roots.map((root) => `- \`${root.resolvedPath}\` (${root.origin}, recursive=${root.recursive})`),
  '',
  '## Totals',
  '',
  `- Discovered image files: **${inventory.totals.discovered_files}**`,
  `- Unique contents by SHA-256: **${inventory.totals.unique_contents}**`,
  `- Duplicate files: **${inventory.totals.duplicate_files}**`,
  `- Eligible unique assets: **${inventory.totals.eligible_files}**`,
  `- Total bytes discovered: **${inventory.totals.total_bytes}**`,
  `- Unique bytes: **${inventory.totals.unique_bytes}**`,
  `- Eligible bytes: **${inventory.totals.eligible_bytes}**`,
  `- Confidence: high ${inventory.totals.by_confidence.high}, medium ${inventory.totals.by_confidence.medium}, low ${inventory.totals.by_confidence.low}`,
  '',
  '## Categories',
  '',
  '| Category | Unique assets | Eligible | Bytes |',
  '| --- | ---: | ---: | ---: |',
  ...Object.entries(categories).map(
    ([category, item]) => `| \`${category}\` | ${item.assets} | ${item.eligible} | ${item.bytes} |`
  ),
  '',
  '## Duplicates',
  '',
  ...(records.filter((record) => record.duplicate_of).length
    ? records
        .filter((record) => record.duplicate_of)
        .map((record) => `- \`${record.original_path}\` duplicates \`${record.duplicate_of}\``)
    : ['- None']),
  '',
  '## Quarantine / unclassified',
  '',
  ...(records.filter((record) => record.category.includes('quarantine') || record.category.includes('unclassified')).length
    ? records
        .filter((record) => record.category.includes('quarantine') || record.category.includes('unclassified'))
        .map((record) => `- \`${record.original_path}\` → \`${record.category}\` (${record.classification_reason})`)
    : ['- None']),
  '',
  '## Limitations',
  '',
  '- Only the allowlisted directories were scanned; the Android filesystem was not searched.',
  '- Symlinks were not followed.',
  '- Classification uses filenames, source paths and Hero/SubCard metadata. Ambiguous files are quarantined.',
  '- No asset was uploaded. The R2 upload phase is credential-gated.',
  ''
];
fs.writeFileSync(REPORT_PATH, lines.join('\n'));

console.log(
  JSON.stringify(
    {
      inventory: path.relative(ROOT, INVENTORY_PATH),
      report: path.relative(ROOT, REPORT_PATH),
      totals: inventory.totals
    },
    null,
    2
  )
);
