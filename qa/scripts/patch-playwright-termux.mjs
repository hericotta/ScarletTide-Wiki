#!/usr/bin/env node
/**
 * Termux/Android compatibility shim for Playwright.
 *
 * Playwright's host registry assumes `process.platform` is linux/darwin/win32.
 * Termux reports `android`, which makes playwright-core throw while computing
 * its browser cache directory, before any CDP connection can be made.
 *
 * This patch only widens the three cache-directory checks to accept android.
 * It does not download or patch any browser binary. On Linux/macOS/Windows it
 * is a harmless no-op.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(root, 'node_modules', 'playwright-core', 'lib', 'coreBundle.js');

if (!fs.existsSync(target)) {
  console.warn('[qa] playwright-core not installed; skipping Termux shim');
  process.exit(0);
}

let source = fs.readFileSync(target, 'utf8');
const original = source;
let patched = 0;

function widenLinuxCacheCheck(text, assignment) {
  const needle = `if (process.platform === "linux")\n    ${assignment}`;
  const replacement = `if (process.platform === "linux" || process.platform === "android")\n    ${assignment}`;
  if (text.includes(needle)) {
    patched += 1;
    return text.split(needle).join(replacement);
  }
  return text;
}

source = widenLinuxCacheCheck(
  source,
  'return process.env.XDG_CACHE_HOME || import_path19.default.join(import_os8.default.homedir(), ".cache");'
);
source = widenLinuxCacheCheck(
  source,
  'return process.env.XDG_CACHE_HOME || import_path33.default.join(import_os16.default.homedir(), ".cache");'
);
source = widenLinuxCacheCheck(
  source,
  'localCacheDir = process.env.XDG_CACHE_HOME || import_path55.default.join(import_os22.default.homedir(), ".cache");'
);

if (patched === 0) {
  if (source.includes('process.platform === "android"')) {
    console.log('[qa] Playwright Termux shim already applied');
  } else {
    console.warn('[qa] Playwright Termux shim patterns not found; verify playwright-core version');
  }
  process.exit(0);
}

fs.writeFileSync(target, source);
console.log(`[qa] Applied Playwright Termux shim (${patched} cache-directory checks)`);
