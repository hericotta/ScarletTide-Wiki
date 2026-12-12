#!/usr/bin/env node
/**
 * Verify Sisyphus-Deck has no hardcoded provider hostnames in application
 * code and that ops scripts read the public URL from the environment.
 * Exit: 0 = portable, 1 = violations, 2 = config errors.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDomainConfig, parseEnvFile, redactSecrets } from './domain-config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const json = args.includes('--json');
const envFileIdx = args.indexOf('--env-file');
const fileEnv = envFileIdx >= 0 && args[envFileIdx + 1]
  ? parseEnvFile(fs.readFileSync(path.resolve(args[envFileIdx + 1]), 'utf8'))
  : {};
const cfg = loadDomainConfig({ ...fileEnv, ...process.env });

const violations = [];
const notes = [];

function walk(dir, exts, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, exts, out);
    else if (exts.includes(path.extname(entry.name))) out.push(full);
  }
  return out;
}

// 1. Application source must not embed provider hostnames.
const PROVIDER_RE = /zrok\.io|trycloudflare\.com|sisyphus\.share/i;
for (const file of walk(path.join(ROOT, 'src'), ['.ts', '.svelte', '.js'])) {
  const text = fs.readFileSync(file, 'utf8');
  if (PROVIDER_RE.test(text)) {
    violations.push(`hardcoded provider hostname in ${path.relative(ROOT, file)}`);
  }
}

// 2. Ops scripts may keep the legacy default ONLY behind an env override.
for (const rel of [
  'scripts/operations/zeroera-supervisor.sh',
  'scripts/production-auto-deploy.sh',
  'scripts/operations/ops-status.mjs'
]) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) {
    violations.push(`missing ops script ${rel}`);
    continue;
  }
  const text = fs.readFileSync(file, 'utf8');
  if (!/PUBLIC_BASE_URL/.test(text)) {
    violations.push(`${rel} must read PUBLIC_BASE_URL from the environment`);
  }
}

// 3. Example config must document the required variables.
const EXAMPLE_VARS = [
  'PUBLIC_BASE_URL', 'PUBLIC_API_URL', 'PUBLIC_ASSET_URL', 'PUBLIC_STATUS_URL',
  'TUNNEL_PROVIDER', 'TUNNEL_ORIGIN_URL', 'DNS_PROVIDER', 'CLOUDFLARE_API_TOKEN_FILE'
];
const examplePath = path.join(ROOT, 'config', 'domain.example.env');
if (!fs.existsSync(examplePath)) {
  violations.push('config/domain.example.env missing');
} else {
  const example = fs.readFileSync(examplePath, 'utf8');
  for (const name of EXAMPLE_VARS) {
    if (!new RegExp(`^${name}=`, 'm').test(example)) violations.push(`config/domain.example.env lacks ${name}=`);
  }
  if (/token\s*=\s*\S+/i.test(example.replace(/_FILE=/g, ''))) {
    violations.push('config/domain.example.env appears to contain a literal token value');
  }
}

for (const warning of cfg.warnings) notes.push(warning);

const result = {
  ok: violations.length === 0 && cfg.errors.length === 0,
  hostname: cfg.hostname,
  tunnelProvider: cfg.tunnelProvider || '(unset)',
  dnsProvider: cfg.dnsProvider || '(unset)',
  legacyFallback: cfg.legacyFallback,
  errors: cfg.errors,
  violations,
  notes
};

if (json) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`hostname: ${result.hostname} (legacyFallback=${result.legacyFallback})`);
  console.log(`tunnelProvider: ${result.tunnelProvider} dnsProvider: ${result.dnsProvider}`);
  for (const n of notes) console.log(`warn: ${redactSecrets(n)}`);
  for (const e of cfg.errors) console.log(`error: ${e}`);
  for (const v of violations) console.log(`violation: ${v}`);
  console.log(result.ok ? 'PASS: domain configuration is provider-portable' : 'FAIL: portability violations found');
}
process.exit(cfg.errors.length ? 2 : violations.length ? 1 : 0);
