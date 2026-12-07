import { execFile } from 'node:child_process';
import path from 'node:path';

/**
 * The only Rust operations TypeScript is allowed to invoke through this
 * runner. Keeping an explicit map avoids passing arbitrary commands to the
 * binary and documents the CLI surface in one place.
 */
export const RUST_OPERATIONS = Object.freeze({
  'source.verify': ['source', 'verify'],
  inventory: ['inventory'],
  'schema.detect': ['schema', 'detect'],
  'source.validate': ['source', 'validate'],
  'normalize.tables': ['normalize', 'tables'],
  'version.diff': ['version', 'diff'],
  'assets.inventory': ['assets', 'inventory'],
  'localization.audit': ['localization', 'audit']
});

const CONTRACT_VERSION = '1.0.0';
const OPERATION_ID = /^op-[a-z0-9-]+$/;
const STATUSES = new Set(['ok', 'warning', 'failed', 'skipped', 'partial']);
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_BUFFER = 64 * 1024 * 1024;

export class RustOperationError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {Record<string, unknown>} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'RustOperationError';
    this.code = code;
    this.details = details;
  }

  toJSON() {
    return { code: this.code, message: this.message, details: this.details };
  }
}

/**
 * Run a whitelisted Rust operation and return a structured result. This does
 * not throw for Rust failures; callers receive `{ ok: false, error }` and may
 * provide a TypeScript fallback.
 *
 * @param {keyof typeof RUST_OPERATIONS | string} operation
 * @param {{
 *   args?: string[],
 *   binary?: string,
 *   cwd?: string,
 *   env?: Record<string, string | undefined>,
 *   timeoutMs?: number,
 *   maxBuffer?: number,
 *   fallback?: (error: RustOperationError) => unknown | Promise<unknown>
 * }} [options]
 * @returns {Promise<
 *   | { ok: true, source: 'rust', envelope: Record<string, unknown>, durationMs: number }
 *   | { ok: true, source: 'typescript-fallback', value: unknown, rustError: Record<string, unknown> }
 *   | { ok: false, source: 'rust', error: Record<string, unknown> }
 * >}
 */
export async function runRustOperation(operation, options = {}) {
  const started = Date.now();
  try {
    const envelope = await invokeRust(operation, options);
    return {
      ok: true,
      source: 'rust',
      envelope,
      durationMs: Date.now() - started
    };
  } catch (error) {
    const rustError =
      error instanceof RustOperationError
        ? error
        : new RustOperationError('RUST_UNKNOWN_ERROR', String(error));
    if (typeof options.fallback === 'function') {
      const value = await options.fallback(rustError);
      return {
        ok: true,
        source: 'typescript-fallback',
        value,
        rustError: rustError.toJSON()
      };
    }
    return { ok: false, source: 'rust', error: rustError.toJSON() };
  }
}

/**
 * @param {string} operation
 * @param {{
 *   args?: string[],
 *   binary?: string,
 *   cwd?: string,
 *   env?: Record<string, string | undefined>,
 *   timeoutMs?: number,
 *   maxBuffer?: number
 * }} options
 */
async function invokeRust(operation, options) {
  const operationArgs = RUST_OPERATIONS[operation];
  if (!operationArgs) {
    throw new RustOperationError(
      'RUST_UNKNOWN_OPERATION',
      `Unknown Rust operation: ${operation}`
    );
  }
  if (options.args && !Array.isArray(options.args)) {
    throw new RustOperationError('RUST_INVALID_ARGUMENTS', 'args must be an array');
  }
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    throw new RustOperationError(
      'RUST_INVALID_TIMEOUT',
      'timeoutMs must be a positive integer'
    );
  }

  const cwd = options.cwd ?? process.cwd();
  const binary =
    options.binary ??
    process.env.ZEROERA_RUST_BIN ??
    path.join(cwd, 'tools', 'zeroera', 'target', 'release', 'zeroera');
  const args = [...operationArgs, ...(options.args ?? [])];
  const result = await execFileResult(binary, args, {
    cwd,
    timeout: timeoutMs,
    maxBuffer: options.maxBuffer ?? DEFAULT_MAX_BUFFER,
    env: { ...process.env, ...options.env }
  });

  if (result.error?.code === 'ENOENT') {
    throw new RustOperationError(
      'RUST_BINARY_MISSING',
      `Rust binary not found: ${binary}`,
      { binary }
    );
  }
  if (result.error?.killed || result.signal === 'SIGKILL') {
    throw new RustOperationError(
      'RUST_TIMEOUT',
      `Rust operation timed out after ${timeoutMs} ms`,
      { operation, timeoutMs }
    );
  }
  if (result.error?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
    throw new RustOperationError(
      'RUST_OUTPUT_TOO_LARGE',
      'Rust operation output exceeded maxBuffer',
      { operation }
    );
  }
  if (!result.stdout.trim()) {
    throw new RustOperationError(
      'RUST_NO_OUTPUT',
      'Rust operation produced no JSON output',
      { operation, stderr: result.stderr.slice(0, 4000) }
    );
  }

  let envelope;
  try {
    envelope = JSON.parse(result.stdout);
  } catch (error) {
    throw new RustOperationError(
      'RUST_INVALID_JSON',
      `Rust operation did not emit valid JSON: ${error.message}`,
      { operation, stderr: result.stderr.slice(0, 4000) }
    );
  }

  const contractError = validateEnvelope(envelope, operation);
  if (contractError) {
    throw new RustOperationError('RUST_CONTRACT_INVALID', contractError, {
      operation
    });
  }

  if (envelope.status === 'failed' || envelope.exitCode !== 0) {
    throw new RustOperationError(
      'RUST_OPERATION_FAILED',
      `Rust operation ${operation} failed with exit code ${envelope.exitCode}`,
      { operation, errors: envelope.errors }
    );
  }

  return envelope;
}

/**
 * @param {string} binary
 * @param {string[]} args
 * @param {{ cwd: string, timeout: number, maxBuffer: number, env: NodeJS.ProcessEnv }} options
 */
function execFileResult(binary, args, options) {
  return new Promise((resolve) => {
    execFile(binary, args, options, (error, stdout, stderr) => {
      resolve({
        error,
        stdout: String(stdout ?? ''),
        stderr: String(stderr ?? ''),
        signal: error?.signal ?? null
      });
    });
  });
}

/**
 * Lightweight contract guard. The Rust contract test suite remains the
 * authoritative full JSON Schema validation.
 *
 * @param {unknown} envelope
 * @param {string} operation
 * @returns {string | null}
 */
export function validateEnvelope(envelope, operation) {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    return 'Envelope must be an object';
  }
  const value = /** @type {Record<string, unknown>} */ (envelope);
  if (value.contractVersion !== CONTRACT_VERSION) {
    return `Unsupported contractVersion: ${String(value.contractVersion)}`;
  }
  if (value.operation !== operation) {
    return `Expected operation ${operation}, received ${String(value.operation)}`;
  }
  if (typeof value.operationId !== 'string' || !OPERATION_ID.test(value.operationId)) {
    return 'operationId is missing or malformed';
  }
  if (typeof value.status !== 'string' || !STATUSES.has(value.status)) {
    return `Invalid status: ${String(value.status)}`;
  }
  if (!Number.isInteger(value.exitCode) || value.exitCode < 0 || value.exitCode > 255) {
    return 'exitCode must be an integer from 0 to 255';
  }
  for (const field of ['startedAt', 'finishedAt']) {
    if (typeof value[field] !== 'string' || Number.isNaN(Date.parse(value[field]))) {
      return `${field} must be an RFC 3339 timestamp`;
    }
  }
  for (const field of ['inputs', 'outputs', 'reports', 'errors', 'warnings']) {
    if (!Array.isArray(value[field])) {
      return `${field} must be an array`;
    }
  }
  if (!value.summary || typeof value.summary !== 'object' || Array.isArray(value.summary)) {
    return 'summary must be an object';
  }
  for (const [index, issue] of value.errors.entries()) {
    if (
      !issue ||
      typeof issue !== 'object' ||
      typeof issue.code !== 'string' ||
      typeof issue.message !== 'string'
    ) {
      return `errors[${index}] must have string code and message`;
    }
  }
  for (const [index, issue] of value.warnings.entries()) {
    if (
      !issue ||
      typeof issue !== 'object' ||
      typeof issue.code !== 'string' ||
      typeof issue.message !== 'string'
    ) {
      return `warnings[${index}] must have string code and message`;
    }
  }
  return null;
}
