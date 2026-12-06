import { unzipSync } from 'fflate';

export const IMPORT_LIMITS = Object.freeze({
  jsonBytes: 1_000_000,
  zipBytes: 4_000_000,
  entryBytes: 1_000_000,
  totalUncompressedBytes: 8_000_000,
  entries: 256,
  sampleRows: 3,
  fieldDetails: 80
});

export class ImportAnalysisError extends Error {
  /**
   * @param {'zip-too-large' | 'too-many-entries' | 'total-uncompressed-too-large' | 'zip-invalid'} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'ImportAnalysisError';
    this.code = code;
  }
}

/**
 * @param {unknown} value
 * @returns {string}
 */
export function valueType(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function sampleValue(value) {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return value.length > 80 ? `${value.slice(0, 77)}...` : value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return `[array(${value.length})]`;
  if (typeof value === 'object') return '[object]';
  return String(value);
}

/**
 * Read-only structural and duplicate analysis for a parsed JSON document.
 * This does not validate against any table-specific schema.
 *
 * @param {unknown} parsed
 * @param {number} bytes
 */
export function analyzeJson(parsed, bytes = 0) {
  const rootIsArray = Array.isArray(parsed);
  const rootType = valueType(parsed);
  const rows = rootIsArray ? parsed : [parsed];
  const objectRows = rows.filter((row) => row && typeof row === 'object' && !Array.isArray(row));

  /** @type {Map<string, { name: string; present: number; nulls: number; types: Map<string, number>; samples: string[] }>} */
  const fieldMap = new Map();
  for (const row of objectRows) {
    for (const [name, value] of Object.entries(row)) {
      let field = fieldMap.get(name);
      if (!field) {
        field = { name, present: 0, nulls: 0, types: new Map(), samples: [] };
        fieldMap.set(name, field);
      }
      field.present += 1;
      if (value === null) field.nulls += 1;
      const type = valueType(value);
      field.types.set(type, (field.types.get(type) ?? 0) + 1);
      if (field.samples.length < 3) field.samples.push(sampleValue(value));
    }
  }

  const idField = objectRows.some((row) => Object.prototype.hasOwnProperty.call(row, 'ID'))
    ? 'ID'
    : objectRows.some((row) => Object.prototype.hasOwnProperty.call(row, 'id'))
      ? 'id'
      : null;

  const idCounts = new Map();
  let missingIds = 0;
  if (idField) {
    for (const row of objectRows) {
      const value = row[idField];
      if (value === undefined || value === null || value === '') {
        missingIds += 1;
        continue;
      }
      const key = String(value);
      idCounts.set(key, (idCounts.get(key) ?? 0) + 1);
    }
  }

  const duplicateSamples = [...idCounts.entries()]
    .filter(([, count]) => count > 1)
    .slice(0, 20)
    .map(([id, count]) => ({ id, count }));

  const fields = [...fieldMap.keys()].sort();
  const fieldDetails = [...fieldMap.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, IMPORT_LIMITS.fieldDetails)
    .map((field) => ({
      name: field.name,
      present: field.present,
      missing: objectRows.length - field.present,
      nulls: field.nulls,
      types: [...field.types.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([type, count]) => ({ type, count })),
      samples: field.samples
    }));

  return {
    bytes,
    rootIsArray,
    rootType,
    rows: rows.length,
    objectRows: objectRows.length,
    invalidRows: rows.length - objectRows.length,
    fields,
    fieldDetails,
    fieldDetailsTruncated: fieldMap.size > fieldDetails.length,
    idField,
    missingIds,
    duplicateIds: duplicateSamples.reduce((sum, entry) => sum + entry.count - 1, 0),
    duplicateSamples,
    sample: rows.slice(0, IMPORT_LIMITS.sampleRows)
  };
}

/**
 * @param {string} name
 */
function isSafeZipPath(name) {
  if (!name || name.includes('\0') || name.includes('\\')) return false;
  if (name.startsWith('/') || /^[A-Za-z]:/.test(name)) return false;
  return name.split('/').every((part) => part !== '..');
}

/**
 * @param {string} name
 */
function isIgnoredZipEntry(name) {
  const parts = name.split('/');
  return parts.includes('__MACOSX') || parts[parts.length - 1] === '.DS_Store';
}

/**
 * @param {string} name
 */
function isJsonEntry(name) {
  return /\.json$/i.test(name);
}

/**
 * Read-only ZIP analysis. Files are decompressed in memory only when they are
 * safe, small JSON entries. No archive member is ever written to disk.
 *
 * @param {Uint8Array} buffer
 */
export function analyzeZip(buffer) {
  if (buffer.byteLength > IMPORT_LIMITS.zipBytes) {
    throw new ImportAnalysisError(
      'zip-too-large',
      `ZIP is ${buffer.byteLength} bytes; the dry-run limit is ${IMPORT_LIMITS.zipBytes} bytes.`
    );
  }

  /** @type {Array<{ name: string; compressedSize: number; originalSize: number; status: string }>} */
  const entryList = [];
  const seenNames = new Set();
  const unsafePaths = [];
  const duplicateEntries = [];
  const oversizedEntries = [];
  let totalUncompressed = 0;
  let jsonEntries = 0;

  let unzipped;
  try {
    unzipped = unzipSync(buffer, {
      filter(file) {
        if (entryList.length >= IMPORT_LIMITS.entries) {
          throw new ImportAnalysisError(
            'too-many-entries',
            `ZIP has more than ${IMPORT_LIMITS.entries} entries; the dry-run limit is ${IMPORT_LIMITS.entries}.`
          );
        }

        totalUncompressed += file.originalSize;
        if (totalUncompressed > IMPORT_LIMITS.totalUncompressedBytes) {
          throw new ImportAnalysisError(
            'total-uncompressed-too-large',
            `ZIP expands to more than ${IMPORT_LIMITS.totalUncompressedBytes} bytes; the dry-run limit is ${IMPORT_LIMITS.totalUncompressedBytes} bytes.`
          );
        }

        const directory = file.name.endsWith('/');
        const ignored = isIgnoredZipEntry(file.name);
        const safe = isSafeZipPath(file.name);
        const json = !directory && !ignored && isJsonEntry(file.name);
        let status = 'skipped';

        if (directory) {
          status = 'directory';
        } else if (!safe) {
          status = 'unsafe';
          unsafePaths.push(file.name);
        } else if (!json) {
          status = ignored ? 'ignored' : 'skipped';
        } else if (file.originalSize > IMPORT_LIMITS.entryBytes) {
          status = 'too-large';
          oversizedEntries.push({ name: file.name, bytes: file.originalSize });
        } else if (seenNames.has(file.name)) {
          status = 'duplicate';
          duplicateEntries.push(file.name);
        } else {
          status = 'selected';
          seenNames.add(file.name);
          jsonEntries += 1;
        }

        entryList.push({
          name: file.name,
          compressedSize: file.size,
          originalSize: file.originalSize,
          status
        });
        return status === 'selected';
      }
    });
  } catch (error) {
    if (error instanceof ImportAnalysisError) throw error;
    throw new ImportAnalysisError(
      'zip-invalid',
      error instanceof Error ? error.message : 'The archive could not be read as a ZIP file.'
    );
  }

  const files = [];
  /** @type {Array<{ name: string; code: string; message: string }>} */
  const errors = [];
  let inspected = 0;

  for (const [name, bytes] of Object.entries(unzipped)) {
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
    } catch (error) {
      errors.push({
        name,
        code: 'invalid-utf8',
        message: error instanceof Error ? error.message : 'Entry is not valid UTF-8.'
      });
      continue;
    }

    try {
      const parsed = JSON.parse(text);
      files.push({ name, bytes: bytes.byteLength, analysis: analyzeJson(parsed, bytes.byteLength) });
      inspected += 1;
    } catch (error) {
      errors.push({
        name,
        code: 'invalid-json',
        message: error instanceof Error ? error.message : 'Entry is not valid JSON.'
      });
    }
  }

  return {
    bytes: buffer.byteLength,
    entries: entryList.length,
    directories: entryList.filter((entry) => entry.status === 'directory').length,
    jsonEntries,
    inspected,
    totalUncompressed,
    unsafePaths,
    duplicateEntries,
    oversizedEntries,
    errors,
    entryList,
    files
  };
}
