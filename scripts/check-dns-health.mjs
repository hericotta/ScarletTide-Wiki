#!/usr/bin/env node
/**
 * DNS + TLS health probe for the configured public hostname.
 * Read-only; needs no credentials. Exit: 0 ok, 1 resolution/TLS failure,
 * 2 blocked (network unreachable/timeout).
 */
import dns from 'node:dns/promises';
import tls from 'node:tls';
import { loadDomainConfig } from './domain-config.mjs';

const cfg = loadDomainConfig(process.env);
const json = process.argv.includes('--json');
const timeoutMs = Number(process.env.DNS_HEALTH_TIMEOUT_MS || 15000);

async function resolveAll(hostname) {
  const out = { A: [], AAAA: [], CNAME: [] };
  for (const type of Object.keys(out)) {
    try {
      const fn = { A: 'resolve4', AAAA: 'resolve6', CNAME: 'resolveCname' }[type];
      out[type] = await dns[fn](hostname, { timeout: timeoutMs });
    } catch (error) {
      out[type] = [];
      out[`${type}Error`] = error.code || String(error);
    }
  }
  return out;
}

function probeTls(hostname) {
  return new Promise((resolve) => {
    const socket = tls.connect({ host: hostname, port: 443, servername: hostname, timeout: timeoutMs });
    const done = (value) => {
      socket.destroy();
      resolve(value);
    };
    socket.once('secureConnect', () => {
      const cert = socket.getPeerCertificate(true);
      done({
        authorized: socket.authorized,
        protocol: socket.getProtocol(),
        issuer: cert?.issuer?.O || cert?.issuer?.CN || null,
        validTo: cert?.valid_to || null,
        subjectAltNames: (cert?.subjectaltname || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 8)
      });
    });
    socket.once('timeout', () => done({ error: 'tls-timeout' }));
    socket.once('error', (e) => done({ error: e.code || String(e) }));
  });
}

const hostname = cfg.hostname;
const records = hostname ? await resolveAll(hostname) : {};
const hasAddress = (records.A?.length || records.AAAA?.length || records.CNAME?.length) > 0;
const tlsInfo = hostname && !cfg.legacyFallback ? await probeTls(hostname) : await probeTls(hostname);
const tlsOk = tlsInfo && !tlsInfo.error && (tlsInfo.authorized || tlsInfo.validTo);

const result = {
  hostname,
  legacyFallback: cfg.legacyFallback,
  records,
  resolves: hasAddress,
  tls: tlsInfo,
  tlsOk: Boolean(tlsOk)
};

if (json) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`hostname: ${hostname}`);
  console.log(`records: ${JSON.stringify(records)}`);
  console.log(`tls: ${JSON.stringify(tlsInfo)}`);
  console.log(hasAddress && tlsOk ? 'PASS: DNS resolves and TLS answers' : 'FAIL: DNS/TLS check failed');
}
if (!hasAddress) process.exit(1);
if (tlsInfo?.error === 'tls-timeout' || tlsInfo?.error === 'ECONNREFUSED' || tlsInfo?.error === 'ENOTFOUND') {
  process.exit(2);
}
process.exit(tlsOk ? 0 : 1);
