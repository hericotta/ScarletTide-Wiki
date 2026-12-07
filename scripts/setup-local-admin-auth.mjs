#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  hashPassword,
  isAuthConfigured,
  parsePasswordHash
} from '../src/lib/server/admin-auth.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV_FILE = path.join(ROOT, '.env');
const RUNTIME_DIR = path.join(ROOT, '.runtime');
const PASSWORD_FILE = path.join(RUNTIME_DIR, 'admin-password.txt');

function readEnv(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split(/\r?\n/);
}

function envValue(lines, key) {
  let value = '';
  for (const line of lines) {
    const match = line.match(new RegExp(`^\\s*${key}\\s*=\\s*(.*)$`));
    if (match) value = match[1].trim();
  }
  return value;
}

function setEnvValue(lines, key, value) {
  let found = false;
  const next = lines.map((line) => {
    if (new RegExp(`^\\s*${key}\\s*=`).test(line)) {
      found = true;
      return `${key}=${value}`;
    }
    return line;
  });
  if (!found) next.push(`${key}=${value}`);
  return next;
}

const lines = readEnv(ENV_FILE);
const currentHash = envValue(lines, 'ADMIN_PASSWORD_HASH');
const currentSecret = envValue(lines, 'ADMIN_SESSION_SECRET');
if (isAuthConfigured({ passwordHash: currentHash, secret: currentSecret })) {
  console.log(
    JSON.stringify({
      configured: true,
      generated: false,
      hashValid: parsePasswordHash(currentHash) !== null,
      secretBytes: Buffer.byteLength(currentSecret)
    })
  );
  process.exit(0);
}

const password = crypto.randomBytes(18).toString('base64url');
const secret = crypto.randomBytes(32).toString('base64url');
const hash = hashPassword(password);
let next = [...lines];
next = setEnvValue(next, 'ADMIN_PASSWORD_HASH', hash);
next = setEnvValue(next, 'ADMIN_SESSION_SECRET', secret);
fs.writeFileSync(ENV_FILE, `${next.join('\n').replace(/\n+$/, '')}\n`, { mode: 0o600 });
fs.chmodSync(ENV_FILE, 0o600);

fs.mkdirSync(RUNTIME_DIR, { recursive: true, mode: 0o700 });
fs.chmodSync(RUNTIME_DIR, 0o700);
fs.writeFileSync(PASSWORD_FILE, `${password}\n`, { mode: 0o600 });
fs.chmodSync(PASSWORD_FILE, 0o600);

console.log(
  JSON.stringify({
    configured: true,
    generated: true,
    hashValid: true,
    secretBytes: Buffer.byteLength(secret),
    passwordFile: path.relative(ROOT, PASSWORD_FILE)
  })
);
