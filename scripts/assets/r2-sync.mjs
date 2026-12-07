#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

import {
  INVENTORY_PATH,
  MANIFEST_PATH,
  PUBLIC_BASE_URL,
  ROOT,
  readJson,
  sha256,
  writeJson
} from './lib.mjs';

const command = process.argv[2] ?? 'upload';
const flags = new Set(process.argv.slice(3));
const dryRun = flags.has('--dry-run');
const verifyAll = flags.has('--all');
const maxAttempts = Number(process.env.R2_MAX_ATTEMPTS ?? 5);
const statePath = path.join(ROOT, '.runtime', 'r2-upload-state.json');
const bucket = process.env.R2_BUCKET ?? 'zeroera-assets';
const endpoint = process.env.R2_ENDPOINT ?? '';
const accessKey = process.env.R2_ACCESS_KEY_ID ?? '';
const secretKey = process.env.R2_SECRET_ACCESS_KEY ?? '';
const publicBase = (process.env.R2_PUBLIC_BASE_URL ?? PUBLIC_BASE_URL).replace(/\/+$/, '');
const region = process.env.R2_REGION ?? 'auto';
const service = 's3';

function encodeRfc3986(value) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function hmac(key, value) {
  return crypto.createHmac('sha256', key).update(value).digest();
}

function hashHex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function signRequest({
  method,
  url,
  headers = {},
  payloadHash,
  accessKeyId,
  secretAccessKey,
  regionName = region,
  serviceName = service,
  now = new Date()
}) {
  const parsed = new URL(url);
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const signed = {
    ...headers,
    host: parsed.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate
  };
  const normalized = Object.fromEntries(
    Object.entries(signed).map(([key, value]) => [key.toLowerCase(), String(value).trim()])
  );
  const names = Object.keys(normalized).sort();
  const canonicalHeaders = names.map((name) => `${name}:${normalized[name]}\n`).join('');
  const signedHeaders = names.join(';');
  const canonicalUri = parsed.pathname || '/';
  const canonicalQuery = [...parsed.searchParams]
    .sort(([aKey, aValue], [bKey, bValue]) => aKey.localeCompare(bKey) || aValue.localeCompare(bValue))
    .map(([key, value]) => `${encodeRfc3986(key)}=${encodeRfc3986(value)}`)
    .join('&');
  const canonicalRequest = [
    method.toUpperCase(),
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    payloadHash
  ].join('\n');
  const scope = `${dateStamp}/${regionName}/${serviceName}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    hashHex(canonicalRequest)
  ].join('\n');
  const dateKey = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const regionKey = hmac(dateKey, regionName);
  const serviceKey = hmac(regionKey, serviceName);
  const signingKey = hmac(serviceKey, 'aws4_request');
  const signature = hmac(signingKey, stringToSign).toString('hex');
  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const requestHeaders = Object.fromEntries(
    Object.entries(normalized)
      .filter(([name]) => name !== 'host')
      .map(([name, value]) => [name, value])
  );
  return { authorization, headers: requestHeaders, amzDate, canonicalRequest, stringToSign };
}

function objectUrl(objectKey) {
  if (!endpoint) throw new Error('R2_ENDPOINT is required');
  const base = new URL(endpoint);
  const prefix = base.pathname.replace(/\/+$/, '');
  const key = objectKey.split('/').map(encodeRfc3986).join('/');
  return `${base.origin}${prefix}/${encodeRfc3986(bucket)}/${key}`;
}

function requireCredentials() {
  const missing = [];
  if (!endpoint) missing.push('R2_ENDPOINT');
  if (!accessKey) missing.push('R2_ACCESS_KEY_ID');
  if (!secretKey) missing.push('R2_SECRET_ACCESS_KEY');
  if (missing.length) {
    console.error(`Missing required environment variables: ${missing.join(', ')}`);
    console.error('Set bucket-scoped R2 credentials in the local environment; never commit them.');
    process.exit(2);
  }
}

function loadState() {
  return fs.existsSync(statePath) ? readJson(statePath) : {};
}

function saveState(state) {
  writeJson(statePath, state);
}

function inventorySources() {
  const inventory = readJson(INVENTORY_PATH);
  const map = new Map();
  for (const record of inventory.assets) {
    const current = map.get(record.asset_id);
    if (!current || (!current.upload_eligible && record.upload_eligible)) map.set(record.asset_id, record);
  }
  return map;
}

function retryable(status) {
  return status === 408 || status === 429 || status >= 500;
}

async function uploadObject(asset, sourcePath, state) {
  const body = fs.readFileSync(sourcePath);
  const digest = sha256(body);
  if (digest !== asset.sha256) throw new Error(`source checksum changed for ${asset.object_key}`);
  const url = objectUrl(asset.object_key);
  const attemptKey = asset.object_key;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const signed = signRequest({
      method: 'PUT',
      url,
      headers: { 'content-type': asset.mime_type, 'x-amz-meta-sha256': asset.sha256 },
      payloadHash: asset.sha256,
      accessKeyId: accessKey,
      secretAccessKey: secretKey
    });
    try {
      const response = await fetch(url, {
        method: 'PUT',
        headers: { ...signed.headers, authorization: signed.authorization },
        body
      });
      if (response.ok) {
        state[attemptKey] = {
          status: 'uploaded',
          sha256: asset.sha256,
          attempts: attempt,
          uploadedAt: new Date().toISOString()
        };
        saveState(state);
        return { attempts: attempt };
      }
      const text = (await response.text()).slice(0, 300);
      state[attemptKey] = {
        status: 'failed',
        sha256: asset.sha256,
        attempts: attempt,
        lastStatus: response.status,
        lastError: text,
        updatedAt: new Date().toISOString()
      };
      saveState(state);
      if (!retryable(response.status) || attempt === maxAttempts) {
        throw new Error(`PUT ${asset.object_key} failed with HTTP ${response.status}: ${text}`);
      }
    } catch (error) {
      if (attempt === maxAttempts) throw error;
      state[attemptKey] = {
        status: 'retrying',
        sha256: asset.sha256,
        attempts: attempt,
        lastError: error instanceof Error ? error.message : String(error),
        updatedAt: new Date().toISOString()
      };
      saveState(state);
    }
    await delay(Math.min(1000 * 2 ** (attempt - 1), 15_000));
  }
  throw new Error(`upload attempts exhausted for ${asset.object_key}`);
}

async function verifyS3Metadata(asset) {
  const url = objectUrl(asset.object_key);
  const empty = hashHex(Buffer.alloc(0));
  const signed = signRequest({
    method: 'HEAD',
    url,
    payloadHash: empty,
    accessKeyId: accessKey,
    secretAccessKey: secretKey
  });
  const response = await fetch(url, {
    method: 'HEAD',
    headers: { ...signed.headers, authorization: signed.authorization }
  });
  if (!response.ok) return { ok: false, reason: `HEAD HTTP ${response.status}` };
  const metadata = response.headers.get('x-amz-meta-sha256');
  return metadata === asset.sha256
    ? { ok: true, reason: 'metadata sha256 match' }
    : { ok: false, reason: `metadata ${metadata ?? 'missing'} != ${asset.sha256}` };
}

async function verifyPublic(asset) {
  const url = `${publicBase}/${asset.object_key}`;
  const response = await fetch(url, { headers: { accept: asset.mime_type } });
  if (!response.ok) return { ok: false, status: response.status, reason: `HTTP ${response.status}` };
  const body = Buffer.from(await response.arrayBuffer());
  const digest = sha256(body);
  return digest === asset.sha256
    ? { ok: true, status: response.status, reason: 'public checksum match' }
    : { ok: false, status: response.status, reason: `public checksum ${digest} != ${asset.sha256}` };
}

async function upload() {
  const manifest = readJson(MANIFEST_PATH);
  const sources = inventorySources();
  const state = loadState();
  if (!dryRun) requireCredentials();
  const summary = {
    mode: dryRun ? 'dry-run' : 'upload',
    total: manifest.assets.length,
    eligible: 0,
    skippedVerified: 0,
    wouldUpload: 0,
    uploaded: 0,
    verified: 0,
    failed: 0
  };
  for (const asset of manifest.assets) {
    if (!asset.upload_eligible) continue;
    summary.eligible += 1;
    const existing = state[asset.object_key];
    if (existing?.status === 'verified' && existing.sha256 === asset.sha256) {
      summary.skippedVerified += 1;
      continue;
    }
    const source = sources.get(asset.asset_id);
    if (!source) {
      summary.failed += 1;
      console.error(`missing inventory source for ${asset.object_key}`);
      continue;
    }
    if (dryRun) {
      summary.wouldUpload += 1;
      console.log(`would upload ${asset.object_key} (${asset.file_size} bytes)`);
      continue;
    }
    try {
      const result = await uploadObject(asset, source.original_path, state);
      const metadata = await verifyS3Metadata(asset);
      const publicCheck = await verifyPublic(asset);
      if (metadata.ok && publicCheck.ok) {
        state[asset.object_key] = {
          status: 'verified',
          sha256: asset.sha256,
          attempts: result.attempts,
          verifiedAt: new Date().toISOString(),
          publicStatus: publicCheck.status
        };
        saveState(state);
        summary.uploaded += 1;
        summary.verified += 1;
      } else {
        summary.failed += 1;
        state[asset.object_key] = {
          status: 'failed-verification',
          sha256: asset.sha256,
          metadata: metadata.reason,
          public: publicCheck.reason,
          updatedAt: new Date().toISOString()
        };
        saveState(state);
        console.error(`verification failed for ${asset.object_key}: ${metadata.reason}; ${publicCheck.reason}`);
      }
    } catch (error) {
      summary.failed += 1;
      console.error(error instanceof Error ? error.message : String(error));
    }
  }
  console.log(JSON.stringify(summary, null, 2));
  return summary.failed === 0 ? 0 : 1;
}

async function verify() {
  const manifest = readJson(MANIFEST_PATH);
  const state = loadState();
  const summary = { checked: 0, verified: 0, failed: 0 };
  for (const asset of manifest.assets) {
    const status = state[asset.object_key]?.status ?? asset.upload_status;
    if (!verifyAll && status !== 'verified') continue;
    const result = await verifyPublic(asset);
    summary.checked += 1;
    if (result.ok) summary.verified += 1;
    else {
      summary.failed += 1;
      console.error(`verify failed ${asset.object_key}: ${result.reason}`);
    }
  }
  console.log(JSON.stringify(summary, null, 2));
  return summary.failed === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let exitCode = 0;
  if (command === 'upload' || command === 'sync') exitCode = await upload();
  else if (command === 'verify') exitCode = await verify();
  else {
    console.error('Usage: r2-sync.mjs [upload|sync|verify] [--dry-run] [--all]');
    exitCode = 2;
  }
  process.exitCode = exitCode;
}
