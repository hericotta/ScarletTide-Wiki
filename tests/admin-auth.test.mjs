import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MIN_SECRET_BYTES,
  createLoginLimiter,
  hashPassword,
  isAuthConfigured,
  parsePasswordHash,
  signSession,
  verifyPassword,
  verifySession
} from '../src/lib/server/admin-auth.js';

const password = 'correct horse battery staple';
const fastHash = hashPassword(password, { N: 1024 });
const secret = 'test-secret-with-at-least-32-bytes!!';

test('scrypt password hashes verify only the correct password', () => {
  const parsed = parsePasswordHash(fastHash);
  assert.ok(parsed);
  assert.equal(parsed.N, 1024);
  assert.equal(verifyPassword(password, fastHash), true);
  assert.equal(verifyPassword(`${password}x`, fastHash), false);
  assert.equal(verifyPassword(password, 'not-a-hash'), false);
});

test('hashPassword rejects short passwords', () => {
  assert.throws(() => hashPassword('short'), /at least 12 characters/);
});

test('signed sessions verify, expire, and reject tampering', () => {
  const token = signSession(secret, { now: 1_700_000_000_000, ttlSeconds: 60 });
  const payload = verifySession(secret, token, 1_700_000_000_000);
  assert.equal(payload?.sub, 'admin');
  assert.equal(payload?.exp, 1_700_000_060);

  assert.equal(verifySession(secret, token, 1_700_000_061_000), null);
  assert.equal(verifySession('another-secret-with-32-bytes-minimum', token, 1_700_000_000_000), null);

  const [encoded, signature] = token.split('.');
  const tampered = `${encoded.slice(0, -1)}${encoded.endsWith('A') ? 'B' : 'A'}.${signature}`;
  assert.equal(verifySession(secret, tampered, 1_700_000_000_000), null);
  assert.equal(verifySession(secret, 'garbage', 1_700_000_000_000), null);
});

test('authentication requires both a valid hash and a 32-byte secret', () => {
  assert.equal(isAuthConfigured({ passwordHash: fastHash, secret }), true);
  assert.equal(isAuthConfigured({ passwordHash: fastHash, secret: 'short' }), false);
  assert.equal(isAuthConfigured({ passwordHash: 'bad', secret }), false);
  assert.equal(isAuthConfigured({}), false);
  assert.ok(Buffer.byteLength(secret) >= MIN_SECRET_BYTES);
});

test('login limiter blocks after the configured number of failures and resets', () => {
  let now = 0;
  const limiter = createLoginLimiter({ maxAttempts: 2, windowMs: 1000, now: () => now });

  assert.equal(limiter.isBlocked('ip'), false);
  limiter.fail('ip');
  assert.equal(limiter.isBlocked('ip'), false);
  limiter.fail('ip');
  assert.equal(limiter.isBlocked('ip'), true);
  assert.equal(limiter.retryAfterSeconds('ip'), 1);

  now = 1001;
  assert.equal(limiter.isBlocked('ip'), false);

  limiter.fail('ip');
  limiter.reset('ip');
  assert.equal(limiter.isBlocked('ip'), false);
});
