import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  RustOperationError,
  runRustOperation,
  validateEnvelope
} from '../src/lib/server/rust-operations.js';

function envelope(overrides = {}) {
  return {
    contractVersion: '1.0.0',
    operation: 'inventory',
    operationId: 'op-test-1',
    status: 'ok',
    exitCode: 0,
    startedAt: '2026-12-07T00:00:00Z',
    finishedAt: '2026-12-07T00:00:01Z',
    inputs: [],
    outputs: [],
    reports: [],
    summary: {},
    errors: [],
    warnings: [],
    ...overrides
  };
}

function makeScript(body) {
  const directory = mkdtempSync(path.join(tmpdir(), 'zeroera-rust-op-'));
  const file = path.join(directory, 'fake-zeroera');
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
  return { directory, file };
}

test('runs a whitelisted operation and parses a valid envelope', async () => {
  const script = makeScript(`cat <<'JSON'\n${JSON.stringify(envelope())}\nJSON`);
  try {
    const result = await runRustOperation('inventory', { binary: script.file });
    assert.equal(result.ok, true);
    assert.equal(result.source, 'rust');
    assert.equal(result.envelope.operation, 'inventory');
    assert.equal(result.envelope.status, 'ok');
  } finally {
    rmSync(script.directory, { recursive: true, force: true });
  }
});

test('returns a structured error for a failed Rust envelope', async () => {
  const failed = envelope({
    status: 'failed',
    exitCode: 1,
    errors: [{ code: 'SOURCE_HASH_MISMATCH', severity: 'error', message: 'bad hash' }]
  });
  const script = makeScript(`cat <<'JSON'\n${JSON.stringify(failed)}\nJSON\nexit 1`);
  try {
    const result = await runRustOperation('inventory', { binary: script.file });
    assert.equal(result.ok, false);
    assert.equal(result.source, 'rust');
    assert.equal(result.error.code, 'RUST_OPERATION_FAILED');
    assert.equal(result.error.details.errors[0].code, 'SOURCE_HASH_MISMATCH');
  } finally {
    rmSync(script.directory, { recursive: true, force: true });
  }
});

test('uses an explicit TypeScript fallback without hiding the Rust error', async () => {
  const failed = envelope({ status: 'failed', exitCode: 1 });
  const script = makeScript(`cat <<'JSON'\n${JSON.stringify(failed)}\nJSON\nexit 1`);
  try {
    const result = await runRustOperation('inventory', {
      binary: script.file,
      fallback: (error) => ({ fallbackReason: error.code, value: 42 })
    });
    assert.equal(result.ok, true);
    assert.equal(result.source, 'typescript-fallback');
    assert.deepEqual(result.value, { fallbackReason: 'RUST_OPERATION_FAILED', value: 42 });
    assert.equal(result.rustError.code, 'RUST_OPERATION_FAILED');
  } finally {
    rmSync(script.directory, { recursive: true, force: true });
  }
});

test('rejects invalid JSON, invalid contracts, unknown operations, and missing binaries', async () => {
  const invalidJson = makeScript('echo not-json');
  const invalidContract = makeScript(`cat <<'JSON'\n{}\nJSON`);
  try {
    const jsonResult = await runRustOperation('inventory', { binary: invalidJson.file });
    assert.equal(jsonResult.ok, false);
    assert.equal(jsonResult.error.code, 'RUST_INVALID_JSON');

    const contractResult = await runRustOperation('inventory', {
      binary: invalidContract.file
    });
    assert.equal(contractResult.ok, false);
    assert.equal(contractResult.error.code, 'RUST_CONTRACT_INVALID');

    const unknown = await runRustOperation('not.an.operation');
    assert.equal(unknown.ok, false);
    assert.equal(unknown.error.code, 'RUST_UNKNOWN_OPERATION');

    const missing = await runRustOperation('inventory', {
      binary: path.join(invalidJson.directory, 'does-not-exist')
    });
    assert.equal(missing.ok, false);
    assert.equal(missing.error.code, 'RUST_BINARY_MISSING');
  } finally {
    rmSync(invalidJson.directory, { recursive: true, force: true });
    rmSync(invalidContract.directory, { recursive: true, force: true });
  }
});

test('times out a long-running Rust operation', async () => {
  const script = makeScript('sleep 2');
  try {
    const result = await runRustOperation('inventory', {
      binary: script.file,
      timeoutMs: 50
    });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'RUST_TIMEOUT');
  } finally {
    rmSync(script.directory, { recursive: true, force: true });
  }
});

test('validates the envelope shape independently of the process runner', () => {
  assert.equal(validateEnvelope(envelope(), 'inventory'), null);
  assert.match(
    validateEnvelope(envelope({ operation: 'schema.detect' }), 'inventory'),
    /Expected operation/
  );
  assert.match(validateEnvelope(envelope({ operationId: 'bad' }), 'inventory'), /operationId/);
  assert.match(validateEnvelope(envelope({ exitCode: 300 }), 'inventory'), /exitCode/);
  assert.match(validateEnvelope(envelope({ errors: [{}] }), 'inventory'), /errors\[0\]/);
  assert.equal(new RustOperationError('X', 'message').toJSON().code, 'X');
});
