#!/usr/bin/env node
/**
 * Provider-independent DNS records adapter (Cloudflare first).
 *
 * Records file schema (JSON):
 *   { "zone": "wiki.example.eu.org",
 *     "records": [{ "name": "wiki", "type": "CNAME", "content": "<id>.cfargotunnel.com", "proxied": true, "ttl": 1 }] }
 *
 * Commands:
 *   validate <file>   — schema validation only (no network, no credentials)
 *   plan <file>       — print Cloudflare API payloads that WOULD be sent (dry-run default)
 *   export            — list zone records via Cloudflare API (needs CLOUDFLARE_API_TOKEN_FILE; read-only)
 *   apply <file>      — upsert records; requires --apply AND DOMAIN_DNS_MUTATION_CONFIRM=1
 *
 * Tokens are read from the file named by CLOUDFLARE_API_TOKEN_FILE (outside
 * the repo) and never printed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadDomainConfig, redactSecrets } from './domain-config.mjs';

const RECORD_TYPES = ['A', 'AAAA', 'CNAME', 'TXT', 'NS', 'MX'];

export function validateRecordFile(data) {
  const errors = [];
  if (!data || typeof data !== 'object') return ['records file must be a JSON object'];
  if (!data.zone || typeof data.zone !== 'string') errors.push('zone is required');
  if (!Array.isArray(data.records)) errors.push('records must be an array');
  const seen = new Set();
  for (const [i, record] of (data.records || []).entries()) {
    const at = `records[${i}]`;
    if (!record.name || typeof record.name !== 'string') errors.push(`${at}.name required`);
    if (!RECORD_TYPES.includes(record.type)) errors.push(`${at}.type must be one of ${RECORD_TYPES.join(', ')}`);
    if (!record.content || typeof record.content !== 'string') errors.push(`${at}.content required`);
    if (record.type === 'CNAME' && record.content && !/^[a-z0-9.-]+$/i.test(record.content)) {
      errors.push(`${at}.content must be a hostname for CNAME`);
    }
    if (record.proxied && !['A', 'AAAA', 'CNAME'].includes(record.type)) {
      errors.push(`${at}.proxied only supported for A/AAAA/CNAME`);
    }
    const key = `${record.name}|${record.type}|${record.content}`;
    if (seen.has(key)) errors.push(`${at} duplicates an earlier record`);
    seen.add(key);
  }
  if ((data.records || []).some((r) => r.type === 'CNAME') && (data.records || []).some((r) => r.type === 'NS' && r.name === '@')) {
    errors.push('@ cannot be both CNAME and NS apex');
  }
  return errors;
}

export function toCloudflarePayloads(data) {
  return (data.records || []).map((record) => ({
    type: record.type,
    name: record.name === '@' ? data.zone : record.name,
    content: record.content,
    proxied: Boolean(record.proxied),
    ttl: record.proxied ? 1 : record.ttl || 300
  }));
}

async function cloudflareFetch(cfg, method, urlPath, body) {
  const token = fs.readFileSync(cfg.cloudflareApiTokenFile, 'utf8').trim();
  const res = await fetch(`https://api.cloudflare.com/client/v4${urlPath}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000)
  });
  const payload = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, payload };
}

async function main() {
  const argv = process.argv.slice(2);
  const command = argv[0];
  const fileArg = argv.find((a) => a.endsWith('.json'));
  const cfg = loadDomainConfig(process.env);
  const json = argv.includes('--json');

  if (!['validate', 'plan', 'export', 'apply'].includes(command)) {
    console.log('usage: dns-adapter.mjs validate|plan <records.json> | export | apply <records.json> --apply');
    process.exit(2);
  }

  if (command === 'export') {
    if (!cfg.cloudflareApiTokenFile || !cfg.cloudflareZoneId) {
      console.log(JSON.stringify({ blocked: true, blockers: ['CLOUDFLARE_API_TOKEN_FILE and CLOUDFLARE_ZONE_ID are required for export'] }, null, 2));
      process.exit(2);
    }
    const res = await cloudflareFetch(cfg, 'GET', `/zones/${cfg.cloudflareZoneId}/dns_records?per_page=500`);
    const records = (res.payload?.result || []).map((r) => ({ name: r.name, type: r.type, content: r.content, proxied: Boolean(r.proxied), ttl: r.ttl }));
    console.log(JSON.stringify({ zoneId: cfg.cloudflareZoneId, count: records.length, records }, null, 2));
    process.exit(res.ok ? 0 : 1);
  }

  if (!fileArg || !fs.existsSync(fileArg)) {
    console.log(JSON.stringify({ blocked: true, blockers: [`records file not found: ${fileArg || '(none given)'}`] }, null, 2));
    process.exit(2);
  }
  const data = JSON.parse(fs.readFileSync(path.resolve(fileArg), 'utf8'));
  const errors = validateRecordFile(data);

  if (command === 'validate') {
    console.log(json ? JSON.stringify({ valid: errors.length === 0, errors }, null, 2) : errors.length ? `INVALID: ${errors.join('; ')}` : 'PASS: records file is valid');
    process.exit(errors.length ? 1 : 0);
  }

  const payloads = toCloudflarePayloads(data);
  if (command === 'plan') {
    console.log(JSON.stringify({ dryRun: true, zone: data.zone, errors, payloads }, null, 2));
    process.exit(errors.length ? 1 : 0);
  }

  // apply (guarded)
  const confirmed = argv.includes('--apply') && process.env.DOMAIN_DNS_MUTATION_CONFIRM === '1';
  if (!confirmed) {
    console.log(JSON.stringify({ dryRun: true, executed: false, note: 'apply refused: pass --apply and DOMAIN_DNS_MUTATION_CONFIRM=1', payloads }, null, 2));
    process.exit(2);
  }
  if (errors.length) {
    console.log(JSON.stringify({ executed: false, errors }, null, 2));
    process.exit(1);
  }
  if (!cfg.cloudflareApiTokenFile || !cfg.cloudflareZoneId) {
    console.log(JSON.stringify({ executed: false, blocked: true, blockers: ['CLOUDFLARE_API_TOKEN_FILE and CLOUDFLARE_ZONE_ID required'] }, null, 2));
    process.exit(2);
  }
  const existing = await cloudflareFetch(cfg, 'GET', `/zones/${cfg.cloudflareZoneId}/dns_records?per_page=500`);
  const existingByKey = new Map((existing.payload?.result || []).map((r) => [`${r.type}|${r.name}|${r.content}`, r.id]));
  let applied = 0;
  for (const payload of payloads) {
    const key = `${payload.type}|${payload.name}|${payload.content}`;
    const id = existingByKey.get(key);
    const res = id
      ? await cloudflareFetch(cfg, 'PUT', `/zones/${cfg.cloudflareZoneId}/dns_records/${id}`, payload)
      : await cloudflareFetch(cfg, 'POST', `/zones/${cfg.cloudflareZoneId}/dns_records`, payload);
    if (!res.ok) {
      console.log(JSON.stringify({ executed: true, applied, failed: payload, status: res.status, errors: res.payload?.errors || [] }, null, 2));
      process.exit(1);
    }
    applied += 1;
  }
  console.log(JSON.stringify({ executed: true, applied, note: redactSecrets('done') }, null, 2));
  process.exit(0);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  main().catch((error) => {
    console.error(redactSecrets(String(error?.stack || error)));
    process.exit(1);
  });
}
