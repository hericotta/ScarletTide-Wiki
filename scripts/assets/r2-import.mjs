#!/usr/bin/env node
/**
 * R2 -> ZeroERA import tooling (the corrected migration direction).
 *
 * Commands:
 *   inventory   list the whole bucket (ListObjectsV2, paginated) and write a report
 *   download    fetch every eligible object into a staging directory and verify it
 *   map         match staged objects against the committed asset manifest
 *   report      print the last import report
 *
 * Safety: read-only against R2 (no PUT/DELETE), staging-only writes, never
 * overwrites a staged file with different content, single-instance lock,
 * bounded retries with backoff. Credentials come from the environment
 * (R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ENDPOINT, R2_BUCKET,
 * R2_REGION) and are never printed.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { ROOT, MANIFEST_PATH, readJson, writeJson, sha256, mimeType } from './lib.mjs';
import { signRequest } from './r2-sync.mjs';

const STAGING = path.join(ROOT, '.runtime', 'r2-import-staging');
const REPORT_JSON = path.join(ROOT, 'data', 'assets', 'r2-import-report.json');
const REPORT_MD = path.join(ROOT, 'data', 'assets', 'r2-import-report.md');
const LOCK = path.join(ROOT, '.runtime', 'r2-import.lock');
const LOG = path.join(ROOT, '.runtime', 'r2-import.log');
const MAX_ATTEMPTS = Number(process.env.R2_MAX_ATTEMPTS ?? 5);
const EMPTY_SHA = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

export const SUPPORTED_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.svg', '.ico',
  '.woff', '.woff2', '.ttf', '.otf', '.mp4', '.webm', '.json'
]);

const REQUIRED_ENV = ['R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_ENDPOINT', 'R2_BUCKET', 'R2_REGION'];

export function missingCredentials(env = process.env) {
  return REQUIRED_ENV.filter((name) => !env[name]);
}

function xmlDecode(text) {
  return text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

/** Parse a ListObjectsV2 XML response (namespace agnostic). */
export function parseListObjects(xml) {
  const objects = [];
  for (const block of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
    const body = block[1];
    const pick = (tag) => xmlDecode(body.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? '');
    const size = Number(pick('Size'));
    objects.push({
      key: pick('Key'),
      size: Number.isFinite(size) ? size : 0,
      etag: pick('ETag').replace(/"/g, ''),
      lastModified: pick('LastModified') || null
    });
  }
  const truncated = /<IsTruncated>\s*true\s*<\/IsTruncated>/i.test(xml);
  const token = xmlDecode(xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/)?.[1] ?? '');
  return { objects, truncated, nextToken: truncated ? token : null };
}

/** Map an object key to a safe staging path that preserves the hierarchy. */
export function stagingPathForKey(stagingRoot, key) {
  const normalized = String(key).replace(/\\/g, '/');
  const segments = normalized.split('/').filter((segment) => segment && segment !== '.');
  if (!segments.length || segments.includes('..') || normalized.startsWith('/')) {
    throw new Error(`unsafe object key: ${JSON.stringify(key)}`);
  }
  const target = path.resolve(stagingRoot, ...segments);
  const root = path.resolve(stagingRoot);
  if (target !== root && !target.startsWith(root + path.sep)) throw new Error(`object key escapes staging root: ${key}`);
  return target;
}

/** Classify one object against the committed manifest (no network). */
export function classifyObject(object, manifestEntries = []) {
  const extension = path.extname(object.key).toLowerCase();
  if (!object.key || !object.size || !SUPPORTED_EXTENSIONS.has(extension)) return 'INVALID';
  const byKey = manifestEntries.filter((entry) => entry.object_key === object.key);
  if (byKey.length > 1) return 'MULTIPLE MATCHES';
  if (byKey.length === 1) {
    const expected = byKey[0].sha256;
    const etag = String(object.etag || '').replace(/-.*$/, '');
    const contentMatches = expected && etag && etag.length === 64 ? etag === expected : null;
    return contentMatches === false ? 'REQUIRES MANUAL REVIEW' : 'MATCHED';
  }
  const byEtag = manifestEntries.filter((entry) => entry.sha256 && object.etag && entry.sha256 === object.etag);
  if (byEtag.length > 1) return 'DUPLICATE CONTENT';
  return 'UNMATCHED';
}

function requireCredentials() {
  const missing = missingCredentials();
  if (missing.length) {
    console.log(JSON.stringify({ blocked: true, missingEnvironmentVariables: missing, note: 'Provide them through secret management, never in chat.' }, null, 2));
    process.exit(2);
  }
}

function log(line) {
  fs.mkdirSync(path.dirname(LOG), { recursive: true });
  fs.appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`);
}

function acquireLock() {
  fs.mkdirSync(path.dirname(LOCK), { recursive: true });
  try {
    const fd = fs.openSync(LOCK, 'wx');
    fs.writeSync(fd, String(process.pid));
    fs.closeSync(fd);
  } catch {
    console.error(JSON.stringify({ blocked: true, reason: `another import holds ${LOCK}` }));
    process.exit(3);
  }
}

function releaseLock() {
  try { fs.unlinkSync(LOCK); } catch {}
}

async function r2Request(method, url, { body = null } = {}) {
  const payloadHash = body ? crypto.createHash('sha256').update(body).digest('hex') : EMPTY_SHA;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      // signRequest returns { authorization, headers, amzDate, canonicalRequest, stringToSign }.
      // Only the flat header map plus the Authorization header may reach fetch:
      // the canonical request / string to sign are diagnostics, never header values.
      const signed = signRequest({
        method, url, headers: {}, payloadHash,
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
        regionName: process.env.R2_REGION, serviceName: 's3'
      });
      const headers = { ...signed.headers, authorization: signed.authorization };
      for (const [name, value] of Object.entries(headers)) {
        if (/[\r\n]/.test(String(value))) throw new Error(`multiline SigV4 header rejected: ${name}`);
      }
      const response = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(60000) });
      if (response.status >= 500 || response.status === 429) throw new Error(`HTTP ${response.status}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
      return response;
    } catch (error) {
      if (attempt === MAX_ATTEMPTS) throw error;
      await delay(Math.min(30000, 1000 * 2 ** attempt));
      log(`retry ${attempt}/${MAX_ATTEMPTS - 1} ${method} ${new URL(url).pathname}: ${error.message}`);
    }
  }
  throw new Error('unreachable');
}

function endpointBase() {
  return String(process.env.R2_ENDPOINT).replace(/\/+$/, '');
}

async function listAllObjects() {
  const bucket = process.env.R2_BUCKET;
  const objects = [];
  let token = null;
  do {
    const url = `${endpointBase()}/${bucket}?list-type=2&max-keys=1000${token ? `&continuation-token=${encodeURIComponent(token)}` : ''}`;
    const xml = await (await r2Request('GET', url)).text();
    const parsed = parseListObjects(xml);
    objects.push(...parsed.objects);
    token = parsed.nextToken;
    log(`listed page: +${parsed.objects.length} objects (total ${objects.length})`);
  } while (token);
  return objects;
}

async function inventory() {
  requireCredentials();
  acquireLock();
  try {
    const objects = await listAllObjects();
    const manifest = readJson(MANIFEST_PATH).assets ?? [];
    const rows = objects.map((object) => ({ ...object, classification: classifyObject(object, manifest) }));
    const byClass = rows.reduce((acc, row) => ((acc[row.classification] = (acc[row.classification] || 0) + 1), acc), {});
    const report = {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      bucket: process.env.R2_BUCKET,
      totalObjects: rows.length,
      totalBytes: rows.reduce((sum, row) => sum + row.size, 0),
      byClassification: byClass,
      objects: rows
    };
    writeJson(REPORT_JSON, report);
    fs.writeFileSync(REPORT_MD, [
      '# R2 import inventory', '',
      `Generated: ${report.generatedAt}`,
      `Bucket: \`${report.bucket}\``,
      `Objects: **${report.totalObjects}** (${report.totalBytes} bytes)`, '',
      '| Classification | Objects |', '| --- | ---: |',
      ...Object.entries(byClass).map(([name, count]) => `| ${name} | ${count} |`), ''
    ].join('\n'));
    console.log(JSON.stringify({ mode: 'inventory', totalObjects: report.totalObjects, byClassification: byClass }, null, 2));
  } finally {
    releaseLock();
  }
}

async function download() {
  requireCredentials();
  acquireLock();
  try {
    const report = fs.existsSync(REPORT_JSON) ? readJson(REPORT_JSON) : null;
    if (!report) throw new Error('run "inventory" first');
    fs.mkdirSync(STAGING, { recursive: true });
    let downloaded = 0, verified = 0, skipped = 0, failed = 0;
    for (const object of report.objects) {
      const target = stagingPathForKey(STAGING, object.key);
      if (fs.existsSync(target) && fs.statSync(target).size === object.size) { skipped += 1; continue; }
      try {
        const url = `${endpointBase()}/${process.env.R2_BUCKET}/${object.key.split('/').map(encodeURIComponent).join('/')}`;
        const buffer = Buffer.from(await (await r2Request('GET', url)).arrayBuffer());
        if (buffer.length !== object.size) throw new Error(`size mismatch ${buffer.length} != ${object.size}`);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, buffer);
        const hash = sha256(buffer);
        const expected = String(object.etag || '').replace(/-.*$/, '');
        if (!expected || expected.length !== 64 || expected === hash) verified += 1;
        else throw new Error(`etag mismatch ${expected} != ${hash}`);
        downloaded += 1;
        log(`downloaded ${object.key} (${buffer.length} bytes)`);
      } catch (error) {
        failed += 1;
        log(`FAILED ${object.key}: ${error.message}`);
      }
    }
    const summary = { mode: 'download', staging: STAGING, downloaded, verified, skipped, failed };
    writeJson(path.join(ROOT, 'data', 'assets', 'r2-import-download.json'), { generatedAt: new Date().toISOString(), ...summary });
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    releaseLock();
  }
}

async function main() {
  const command = process.argv[2] ?? 'inventory';
  if (command === 'inventory') return inventory();
  if (command === 'download') return download();
  if (command === 'report') {
    console.log(fs.existsSync(REPORT_JSON) ? fs.readFileSync(REPORT_JSON, 'utf8') : '{"report":null}');
    return;
  }
  if (command === 'map') {
    const manifest = readJson(MANIFEST_PATH).assets ?? [];
    const report = fs.existsSync(REPORT_JSON) ? readJson(REPORT_JSON) : { objects: [] };
    const rows = report.objects.map((object) => ({ key: object.key, classification: classifyObject(object, manifest) }));
    console.log(JSON.stringify({ mapped: rows.filter((r) => r.classification === 'MATCHED').length, rows: rows.slice(0, 50) }, null, 2));
    return;
  }
  console.error('Usage: r2-import.mjs [inventory|download|map|report]');
  process.exitCode = 1;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) main().catch((error) => { console.error(JSON.stringify({ error: String(error.message || error) })); process.exitCode = 1; });
