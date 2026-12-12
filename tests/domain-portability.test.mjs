import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import {
  loadDomainConfig,
  parseEnvFile,
  redactSecrets,
  LEGACY_PUBLIC_BASE_URL
} from '../scripts/domain-config.mjs';
import { buildTunnelPlan } from '../scripts/tunnel-adapter.mjs';
import { toCloudflarePayloads, validateRecordFile } from '../scripts/dns-adapter.mjs';

test('defaults fall back to the legacy zrok hostname and flag it', () => {
  const cfg = loadDomainConfig({});
  assert.equal(cfg.publicBaseUrl, LEGACY_PUBLIC_BASE_URL);
  assert.equal(cfg.legacyFallback, true);
  assert.equal(cfg.hostname, 'sisyphus.share.zrok.io');
  assert.equal(cfg.tunnelOriginUrl, 'http://127.0.0.1:3001');
  assert.equal(cfg.publicApiUrl, LEGACY_PUBLIC_BASE_URL);
  assert.ok(cfg.warnings.some((w) => w.includes('falling back')));
});

test('custom PUBLIC_BASE_URL drives api/asset/status defaults', () => {
  const cfg = loadDomainConfig({ PUBLIC_BASE_URL: 'https://wiki.example.eu.org/' });
  assert.equal(cfg.publicBaseUrl, 'https://wiki.example.eu.org');
  assert.equal(cfg.publicApiUrl, 'https://wiki.example.eu.org');
  assert.equal(cfg.publicAssetUrl, 'https://wiki.example.eu.org');
  assert.equal(cfg.hostname, 'wiki.example.eu.org');
  assert.equal(cfg.legacyFallback, false);
  assert.deepEqual(cfg.errors, []);
});

test('non-loopback tunnel origin and plain-http public URLs are rejected', () => {
  const evilOrigin = loadDomainConfig({ TUNNEL_ORIGIN_URL: 'http://192.168.1.50:3001' });
  assert.ok(evilOrigin.errors.some((e) => e.includes('loopback')));
  const plainHttp = loadDomainConfig({ PUBLIC_BASE_URL: 'http://wiki.example.eu.org' });
  assert.ok(plainHttp.errors.some((e) => e.includes('https')));
  const badProvider = loadDomainConfig({ TUNNEL_PROVIDER: 'acme' });
  assert.ok(badProvider.errors.some((e) => e.includes('TUNNEL_PROVIDER')));
});

test('parseEnvFile handles comments, export prefix and quotes', () => {
  const parsed = parseEnvFile('# comment\nexport A=1\nB="two words"\nC=\n\n#D=ignored\n');
  assert.deepEqual(parsed, { A: '1', B: 'two words', C: '' });
});

test('redactSecrets strips tokens and JWTs from diagnostics', () => {
  const out = redactSecrets('token=abc123secret Authorization: Bearer xyz eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signaturepart');
  assert.ok(!out.includes('abc123secret'));
  assert.ok(!out.includes('eyJhbGciOiJIUzI1NiJ9'));
  assert.ok(out.includes('[REDACTED'));
});

test('cloudflare tunnel plan blocks start without a credentials file', () => {
  const cfg = loadDomainConfig({ PUBLIC_BASE_URL: 'https://wiki.example.eu.org', TUNNEL_PROVIDER: 'cloudflare' });
  const plan = buildTunnelPlan('cloudflare', 'start', cfg, {});
  assert.equal(plan.mutating, true);
  assert.equal(plan.blocked, true);
  assert.ok(plan.blockers.some((b) => b.includes('TUNNEL_CREDENTIALS_FILE')));
});

test('zrok tunnel plan is blocked when the supervisor is absent', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zeroera-tunnel-'));
  const cfg = loadDomainConfig({});
  const plan = buildTunnelPlan('zrok', 'status', cfg, { ZEROERA_RUNTIME_DIR: tmp, HOME: tmp });
  assert.equal(plan.blocked, true);
  assert.ok(plan.blockers.some((b) => b.includes('not found')));
});

test('dns record validation and Cloudflare payload mapping', () => {
  const good = {
    zone: 'wiki.example.eu.org',
    records: [
      { name: '@', type: 'CNAME', content: 'abc123.cfargotunnel.com', proxied: true },
      { name: 'status', type: 'A', content: '127.0.0.1', ttl: 300 }
    ]
  };
  assert.deepEqual(validateRecordFile(good), []);
  const payloads = toCloudflarePayloads(good);
  assert.equal(payloads[0].name, 'wiki.example.eu.org');
  assert.equal(payloads[0].proxied, true);
  assert.equal(payloads[0].ttl, 1);

  const bad = { zone: 'x.example', records: [{ name: 'a', type: 'TXT', content: 'v', proxied: true }] };
  assert.ok(validateRecordFile(bad).some((e) => e.includes('proxied')));
  const dup = { zone: 'x.example', records: [good.records[1], good.records[1]] };
  assert.ok(validateRecordFile(dup).some((e) => e.includes('duplicates')));
});
