import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const ADMIN_COOKIE = 'admin_session';
export const SESSION_TTL_SECONDS = 8 * 60 * 60;
export const MIN_SECRET_BYTES = 32;

const SCRYPT_DEFAULTS = Object.freeze({
  N: 16384,
  r: 8,
  p: 1,
  keylen: 32,
  maxmem: 64 * 1024 * 1024
});

/**
 * @param {string} value
 * @returns {Buffer}
 */
function fromBase64url(value) {
  return Buffer.from(value, 'base64url');
}

/**
 * @param {Buffer | Uint8Array} value
 * @returns {string}
 */
function toBase64url(value) {
  return Buffer.from(value).toString('base64url');
}

/**
 * Parse an `scrypt$N$r$p$salt$hash` password verifier.
 *
 * @param {string} encoded
 */
export function parsePasswordHash(encoded) {
  const parts = String(encoded).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return null;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!Number.isInteger(N) || N < 2 || (N & (N - 1)) !== 0) return null;
  if (!Number.isInteger(r) || r < 1) return null;
  if (!Number.isInteger(p) || p < 1) return null;
  const salt = fromBase64url(parts[4]);
  const hash = fromBase64url(parts[5]);
  if (salt.length < 16 || hash.length < 16) return null;
  return { N, r, p, salt, hash };
}

/**
 * Create a scrypt password verifier. Used by the local setup script.
 *
 * @param {string} password
 * @param {{ N?: number; r?: number; p?: number; keylen?: number; maxmem?: number }} [options]
 */
export function hashPassword(password, options = {}) {
  if (typeof password !== 'string' || password.length < 12) {
    throw new Error('Admin password must be at least 12 characters.');
  }
  const { N, r, p, keylen, maxmem } = { ...SCRYPT_DEFAULTS, ...options };
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, keylen, { N, r, p, maxmem });
  return `scrypt$${N}$${r}$${p}$${toBase64url(salt)}$${toBase64url(hash)}`;
}

/**
 * Verify a password against a stored scrypt verifier.
 *
 * @param {string} password
 * @param {string} encoded
 */
export function verifyPassword(password, encoded) {
  const parsed = parsePasswordHash(encoded);
  if (!parsed || typeof password !== 'string') return false;
  try {
    const actual = scryptSync(password, parsed.salt, parsed.hash.length, {
      N: parsed.N,
      r: parsed.r,
      p: parsed.p,
      maxmem: SCRYPT_DEFAULTS.maxmem
    });
    return timingSafeEqual(actual, parsed.hash);
  } catch {
    return false;
  }
}

/**
 * @param {string} secret
 * @param {Buffer | Uint8Array | string} value
 * @returns {Buffer}
 */
function hmac(secret, value) {
  return createHmac('sha256', secret).update(value).digest();
}

/**
 * @param {string} secret
 * @param {{ sub?: string; now?: number; ttlSeconds?: number }} [options]
 */
export function signSession(secret, options = {}) {
  const now = options.now ?? Date.now();
  const ttlSeconds = options.ttlSeconds ?? SESSION_TTL_SECONDS;
  const payload = {
    sub: options.sub ?? 'admin',
    iat: Math.floor(now / 1000),
    exp: Math.floor(now / 1000) + ttlSeconds
  };
  const encoded = toBase64url(Buffer.from(JSON.stringify(payload), 'utf8'));
  const signature = toBase64url(hmac(secret, encoded));
  return `${encoded}.${signature}`;
}

/**
 * Verify a signed session token. Returns the payload only when the HMAC and
 * expiry are valid.
 *
 * @param {string} secret
 * @param {string | undefined | null} token
 * @param {number} [now]
 */
export function verifySession(secret, token, now = Date.now()) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  const expected = hmac(secret, encoded);
  const provided = fromBase64url(signature);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return null;

  try {
    const payload = JSON.parse(fromBase64url(encoded).toString('utf8'));
    if (!payload || typeof payload !== 'object') return null;
    if (payload.sub !== 'admin') return null;
    if (!Number.isFinite(payload.exp) || payload.exp <= Math.floor(now / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

/**
 * Both a valid password verifier and a sufficiently long secret are required.
 * Authentication is never enabled with a weak or implicit secret.
 *
 * @param {{ passwordHash?: string; secret?: string }} config
 */
export function isAuthConfigured({ passwordHash, secret }) {
  if (!passwordHash || !secret) return false;
  if (Buffer.byteLength(secret, 'utf8') < MIN_SECRET_BYTES) return false;
  return parsePasswordHash(passwordHash) !== null;
}

/**
 * Best-effort in-memory login throttle. It resets on restart and is not shared
 * between server instances; a persistent store is required for multi-instance
 * deployments.
 *
 * @param {{ maxAttempts?: number; windowMs?: number; now?: () => number }} [options]
 */
export function createLoginLimiter(options = {}) {
  const maxAttempts = options.maxAttempts ?? 5;
  const windowMs = options.windowMs ?? 15 * 60 * 1000;
  const now = options.now ?? Date.now;
  /** @type {Map<string, { count: number; resetAt: number }>} */
  const attempts = new Map();

  /**
   * @param {string} key
   */
  function current(key) {
    const entry = attempts.get(key);
    if (!entry) return null;
    if (entry.resetAt <= now()) {
      attempts.delete(key);
      return null;
    }
    return entry;
  }

  return {
    /**
     * @param {string} key
     */
    isBlocked(key) {
      const entry = current(key);
      return Boolean(entry && entry.count >= maxAttempts);
    },
    /**
     * @param {string} key
     */
    retryAfterSeconds(key) {
      const entry = current(key);
      if (!entry) return 0;
      return Math.max(0, Math.ceil((entry.resetAt - now()) / 1000));
    },
    /**
     * @param {string} key
     */
    fail(key) {
      const entry = current(key);
      if (entry) entry.count += 1;
      else attempts.set(key, { count: 1, resetAt: now() + windowMs });
    },
    /**
     * @param {string} key
     */
    reset(key) {
      attempts.delete(key);
    }
  };
}
