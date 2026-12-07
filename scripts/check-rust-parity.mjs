#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SOURCE_DIR = path.join(
  ROOT,
  'data',
  'source',
  'game-tables',
  'ScarletTide-ZeroEra-GameTables'
);
const NORMALIZED_DIR = path.join(ROOT, 'data', 'normalized');
const CARGO_MANIFEST = path.join(ROOT, 'tools', 'zeroera', 'Cargo.toml');
const SOURCE_PREFIX = 'data/source/game-tables/ScarletTide-ZeroEra-GameTables';
const NORMALIZED_PREFIX = 'data/normalized';

const failures = [];

function compare(label, actual, expected) {
  try {
    assert.deepStrictEqual(actual, expected);
    console.log(`PASS ${label}`);
  } catch (error) {
    failures.push(label);
    console.error(`DISCREPANCY ${label}`);
    console.error(error.message);
  }
}

function fail(label, message) {
  failures.push(label);
  console.error(`DISCREPANCY ${label}`);
  console.error(message);
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function rootShape(value) {
  if (Array.isArray(value)) {
    return { rootType: 'array', count: value.length };
  }
  if (value === null) {
    return { rootType: 'null', count: 0 };
  }
  if (typeof value === 'object') {
    return { rootType: 'object', count: Object.keys(value).length };
  }
  return { rootType: typeof value, count: 1 };
}

function listJsonFiles(directory) {
  return fs
    .readdirSync(directory)
    .filter((file) => file.endsWith('.json'))
    .sort();
}

function runZeroera(args) {
  if (!fs.existsSync(CARGO_MANIFEST)) {
    throw new Error(`Missing Rust manifest: ${CARGO_MANIFEST}`);
  }

  const stdout = execFileSync(
    'cargo',
    [
      'run',
      '--quiet',
      '--manifest-path',
      CARGO_MANIFEST,
      '--',
      ...args
    ],
    {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'inherit']
    }
  );

  return JSON.parse(stdout);
}

function runInventory() {
  return runZeroera(['inventory']);
}

function runSchemaDetect() {
  return runZeroera(['schema', 'detect']);
}

function main() {
  if (!fs.existsSync(SOURCE_DIR)) {
    throw new Error(`Missing source table directory: ${SOURCE_DIR}`);
  }
  if (!fs.existsSync(NORMALIZED_DIR)) {
    throw new Error(`Missing normalized directory: ${NORMALIZED_DIR}`);
  }

  const envelope = runInventory();
  compare('contractVersion', envelope.contractVersion, '1.0.0');
  compare('operation', envelope.operation, 'inventory');
  compare('errors', envelope.errors, []);
  compare('contract exitCode', envelope.exitCode, 0);
  assert.ok(
    envelope.status === 'ok' || envelope.status === 'warning',
    `inventory status must be ok or warning, found ${envelope.status}`
  );

  const tableIndex = readJson(path.join(NORMALIZED_DIR, 'tables-index.json'));
  const meta = readJson(path.join(NORMALIZED_DIR, 'meta.json'));
  const sourceFiles = listJsonFiles(SOURCE_DIR);
  const normalizedFiles = listJsonFiles(NORMALIZED_DIR);

  compare('Rust source table index vs TypeScript tables-index.json', envelope.summary.source.tableIndex, tableIndex);
  compare('source table count vs meta.json', envelope.summary.source.tables, meta.counts.tables);
  compare('source record count vs meta.json', envelope.summary.source.records, meta.counts.tableRecords);
  compare('empty source tables vs meta.json', envelope.summary.source.emptyTables, meta.emptyTables);
  compare('source table file count', sourceFiles.length, tableIndex.length);
  compare('normalized file count', envelope.summary.normalized.files, normalizedFiles.length);

  const inputs = new Map();
  for (const input of envelope.inputs) {
    if (inputs.has(input.path)) {
      fail('unique input paths', `Duplicate input path: ${input.path}`);
    }
    inputs.set(input.path, input);
  }
  compare(
    'input record count',
    envelope.inputs.length,
    sourceFiles.length + normalizedFiles.length
  );

  for (const table of tableIndex) {
    const relative = `${SOURCE_PREFIX}/${table.file}`;
    const input = inputs.get(relative);
    compare(`source input exists ${table.file}`, Boolean(input), true);
    if (!input) continue;
    compare(`source input role ${table.file}`, input.role, 'source-table');
    compare(`source input sha256 ${table.file}`, input.sha256, table.sha256);
    compare(`source input bytes ${table.file}`, input.bytes, table.bytes);
    compare(`source input exists flag ${table.file}`, input.exists, true);
  }

  const expectedNormalizedIndex = [];
  for (const file of normalizedFiles) {
    const bytes = fs.readFileSync(path.join(NORMALIZED_DIR, file));
    const value = readJson(path.join(NORMALIZED_DIR, file));
    const { rootType, count } = rootShape(value);
    expectedNormalizedIndex.push({
      file,
      rootType,
      count,
      sha256: sha256(bytes),
      bytes: bytes.length
    });

    const relative = `${NORMALIZED_PREFIX}/${file}`;
    const input = inputs.get(relative);
    compare(`normalized input exists ${file}`, Boolean(input), true);
    if (!input) continue;
    compare(`normalized input role ${file}`, input.role, 'normalized');
    compare(`normalized input sha256 ${file}`, input.sha256, sha256(bytes));
    compare(`normalized input bytes ${file}`, input.bytes, bytes.length);
    compare(`normalized input exists flag ${file}`, input.exists, true);
  }

  compare(
    'normalized file fingerprints vs disk',
    envelope.summary.normalized.fileIndex,
    expectedNormalizedIndex
  );

  const metaCountsByFile = {
    'characters.json': 'characters',
    'tide-scars.json': 'tideScars',
    'skills.json': 'skills',
    'equipment.json': 'equipment',
    'items.json': 'items',
    'source-items.json': 'sourceItems',
    'enemies.json': 'enemies',
    'buffs.json': 'buffs',
    'drops.json': 'drops',
    'recipes.json': 'recipes',
    'stages.json': 'stages',
    'story.json': 'story',
    'search-index.json': 'searchDocs',
    'tables-index.json': 'tables'
  };

  const byFile = new Map(
    envelope.summary.normalized.fileIndex.map((entry) => [entry.file, entry])
  );
  for (const [file, metaKey] of Object.entries(metaCountsByFile)) {
    const entry = byFile.get(file);
    if (!entry) {
      fail('meta count mapping', `Rust inventory did not report ${file}.`);
      continue;
    }
    compare(`normalized count ${file} vs meta.json.${metaKey}`, entry.count, meta.counts[metaKey]);
  }

  const emptyPaths = envelope.warnings
    .filter((warning) => warning.code === 'EMPTY_SOURCE_TABLE')
    .map((warning) => warning.path?.split('/').pop()?.replace(/\.json$/, ''))
    .filter(Boolean)
    .sort();
  compare(
    'empty-table warnings vs meta.json',
    emptyPaths,
    [...meta.emptyTables].sort()
  );

  const schema = runSchemaDetect();
  compare('schema operation', schema.operation, 'schema.detect');
  compare('schema contractVersion', schema.contractVersion, '1.0.0');
  compare('schema errors', schema.errors, []);
  compare('schema exitCode', schema.exitCode, 0);
  assert.ok(
    schema.status === 'ok' || schema.status === 'warning',
    `schema detection status must be ok or warning, found ${schema.status}`
  );
  const schemaTables = schema.summary.tableIndex;
  const schemaByName = new Map(schemaTables.map((table) => [table.name, table]));
  compare('schema table names vs tables-index.json', schemaTables.map((table) => table.name), tableIndex.map((table) => table.name));
  compare('schema table count vs tables-index.json', schema.summary.tables, tableIndex.length);
  compare('schema record count vs tables-index.json', schema.summary.records, tableIndex.reduce((sum, table) => sum + table.records, 0));
  compare('schema source bytes vs tables-index.json', schema.summary.totalBytes, tableIndex.reduce((sum, table) => sum + table.bytes, 0));
  compare('schema empty tables vs tables-index.json', schema.summary.emptyTables, tableIndex.filter((table) => table.empty).map((table) => table.name));
  compare('schema duplicate-ID tables vs tables-index.json', schema.summary.duplicateIdTables, tableIndex.filter((table) => table.duplicateIds > 0).length);
  compare('schema field entries vs tables-index.json', schema.summary.fieldEntries, tableIndex.reduce((sum, table) => sum + table.fieldNames.length, 0));
  compare(
    'schema unique field names vs tables-index.json',
    schema.summary.uniqueFieldNames,
    new Set(tableIndex.flatMap((table) => table.fieldNames)).size
  );
  for (const table of tableIndex) {
    const schemaTable = schemaByName.get(table.name);
    compare(`schema table present ${table.name}`, Boolean(schemaTable), true);
    if (!schemaTable) continue;
    compare(`schema records ${table.name}`, schemaTable.records, table.records);
    compare(`schema fields ${table.name}`, schemaTable.fields, table.fieldNames.length);
    compare(
      `schema field names ${table.name}`,
      schemaTable.fieldIndex.map((field) => field.name).sort(),
      [...table.fieldNames].sort()
    );
    compare(`schema id field ${table.name}`, schemaTable.idField, table.idField);
    compare(`schema empty flag ${table.name}`, schemaTable.empty, table.empty);
    compare(`schema duplicate IDs ${table.name}`, schemaTable.duplicateIds, table.duplicateIds);
  }

  if (failures.length > 0) {
    console.error(`\nRust/TypeScript parity: FAIL (${failures.length} discrepancy group(s))`);
    console.error('No files were written. Fix or report the discrepancies; do not silently normalize them away.');
    process.exit(1);
  }

  const sourceBytes = envelope.summary.source.totalBytes;
  const normalizedBytes = envelope.summary.normalized.totalBytes;
  console.log('');
  console.log(
    `Rust inventory: ${envelope.summary.source.tables} tables / ${envelope.summary.source.records} records, ` +
      `${envelope.summary.normalized.files} normalized files`
  );
  console.log(
    `Fingerprints: ${sourceFiles.length} source files (${sourceBytes} bytes), ` +
      `${normalizedFiles.length} normalized files (${normalizedBytes} bytes)`
  );
  console.log(
    `Schema detection: ${schema.summary.tables} tables / ${schema.summary.fieldEntries} field entries / ` +
      `${schema.summary.uniqueFieldNames} unique field names; ${schema.summary.warnings} warning(s)`
  );
  console.log(`Status: ${envelope.status}; warnings: ${envelope.warnings.length}; errors: ${envelope.errors.length}`);
  console.log('Rust/TypeScript read-model parity: PASS');
  console.log('No repository files were written.');
}

try {
  main();
} catch (error) {
  console.error(`Rust/TypeScript parity could not run: ${error.stack ?? error.message}`);
  process.exit(1);
}
