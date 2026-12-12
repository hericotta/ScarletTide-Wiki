#!/usr/bin/env node
/**
 * End-to-end tunnel health: origin (loopback) vs public hostname, including
 * one CSS asset MIME/body check. Read-only.
 * Exit: 0 ok, 1 origin failure, 2 public blocked/degraded.
 */
import { loadDomainConfig } from './domain-config.mjs';

const cfg = loadDomainConfig(process.env);
const json = process.argv.includes('--json');
const timeoutMs = Number(process.env.TUNNEL_HEALTH_TIMEOUT_MS || 20000);

async function probe(url) {
  const started = Date.now();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: 'follow' });
    const body = res.ok ? await res.text().catch(() => '') : '';
    return { url, status: res.status, contentType: res.headers.get('content-type') || '', ms: Date.now() - started, body };
  } catch (error) {
    return { url, status: 0, contentType: '', ms: Date.now() - started, body: '', error: error.name || String(error) };
  }
}

const origin = await probe(`${cfg.tunnelOriginUrl}/`);
let publicProbe = await probe(`${cfg.publicBaseUrl}/`);
let css = null;
if (publicProbe.status === 200) {
  const href = publicProbe.body.match(/href="(\.\/)?(_app\/immutable\/assets\/[^"]+\.css)"/)?.[2];
  if (href) {
    const cssRes = await probe(`${cfg.publicBaseUrl}/${href}`);
    const looksCss = !cssRes.body.trimStart().startsWith('<');
    css = { href, status: cssRes.status, contentType: cssRes.contentType, ms: cssRes.ms, looksCss };
  }
}

const originOk = origin.status === 200;
const publicOk = publicProbe.status === 200;
const slow = publicProbe.ms > 8000;
const classification = !originOk ? 'fail-origin' : !publicOk ? 'blocked-public' : css && !css.looksCss ? 'degraded-asset' : slow ? 'degraded-slow' : 'ok';

const result = {
  hostname: cfg.hostname,
  tunnelProvider: cfg.tunnelProvider || '(unset)',
  legacyFallback: cfg.legacyFallback,
  origin: { status: origin.status, ms: origin.ms, error: origin.error || null },
  public: { status: publicProbe.status, ms: publicProbe.ms, error: publicProbe.error || null },
  css,
  classification
};

if (json) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`origin ${origin.status} (${origin.ms}ms) | public ${publicProbe.status} (${publicProbe.ms}ms) | css ${css ? `${css.status} ${css.contentType} looksCss=${css.looksCss}` : 'n/a'}`);
  console.log(`classification: ${classification}`);
}
process.exit(classification === 'ok' ? 0 : classification === 'fail-origin' ? 1 : 2);
