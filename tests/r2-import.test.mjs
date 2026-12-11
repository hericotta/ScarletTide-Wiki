import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';

import { classifyObject, isDirectoryMarker, missingCredentials, parseListObjects, planStagingAction, stagingPathForKey } from '../scripts/assets/r2-import.mjs';

const xmlPage = `<?xml version="1.0"?><ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
<IsTruncated>true</IsTruncated><NextContinuationToken>tok en+/=</NextContinuationToken>
<Contents><Key>characters/splash/Andoni_idle.webp</Key><LastModified>2026-12-01T00:00:00Z</LastModified><ETag>&quot;abc&quot;</ETag><Size>123</Size></Contents>
<Contents><Key>a&amp;b/icon.png</Key><LastModified>2026-12-01T00:00:00Z</LastModified><ETag>&quot;def&quot;</ETag><Size>45</Size></Contents>
</ListBucketResult>`;

test('ListObjectsV2 XML parses objects, entities and the continuation token', () => {
  const page = parseListObjects(xmlPage);
  assert.equal(page.objects.length, 2);
  assert.equal(page.truncated, true);
  assert.equal(page.nextToken, 'tok en+/=');
  assert.equal(page.objects[0].key, 'characters/splash/Andoni_idle.webp');
  assert.equal(page.objects[0].size, 123);
  assert.equal(page.objects[0].etag, 'abc');
  assert.equal(page.objects[1].key, 'a&b/icon.png');
  assert.equal(parseListObjects('<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>').nextToken, null);
});

test('staging paths preserve the hierarchy and reject traversal', () => {
  const root = path.join('/tmp', 'staging');
  assert.equal(stagingPathForKey(root, 'tidemark/splash/1/a.png'), path.join(root, 'tidemark', 'splash', '1', 'a.png'));
  assert.throws(() => stagingPathForKey(root, '../etc/passwd'));
  assert.throws(() => stagingPathForKey(root, '/abs/path.png'));
  assert.throws(() => stagingPathForKey(root, 'a/../../b.png'));
  assert.throws(() => stagingPathForKey(root, ''));
});

test('objects are classified against the manifest without guessing', () => {
  const manifest = [
    { object_key: 'characters/splash/A.png', sha256: 'a'.repeat(64) },
    { object_key: 'dup/one.png', sha256: 'b'.repeat(64) },
    { object_key: 'dup/two.png', sha256: 'b'.repeat(64) }
  ];
  assert.equal(classifyObject({ key: 'characters/splash/A.png', size: 10, etag: 'a'.repeat(64) }, manifest), 'MATCHED');
  assert.equal(classifyObject({ key: 'characters/splash/A.png', size: 10, etag: 'c'.repeat(64) }, manifest), 'REQUIRES MANUAL REVIEW');
  assert.equal(classifyObject({ key: 'new/asset.png', size: 10, etag: 'd'.repeat(64) }, manifest), 'UNMATCHED');
  assert.equal(classifyObject({ key: 'dup/three.png', size: 10, etag: 'b'.repeat(64) }, manifest), 'DUPLICATE CONTENT');
  assert.equal(classifyObject({ key: 'empty.png', size: 0, etag: 'e' }, manifest), 'INVALID');
  assert.equal(classifyObject({ key: 'script.exe', size: 10, etag: 'f' }, manifest), 'INVALID');
});

test('missing credentials are reported by name only and never required for parsing', () => {
  assert.deepEqual(missingCredentials({}), ['R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_ENDPOINT', 'R2_BUCKET', 'R2_REGION']);
  assert.deepEqual(missingCredentials({ R2_ACCESS_KEY_ID: 'x', R2_SECRET_ACCESS_KEY: 'x', R2_ENDPOINT: 'x', R2_BUCKET: 'x', R2_REGION: 'x' }), []);
});

// --- SigV4 -----------------------------------------------------------------
import crypto from 'node:crypto';
import { signRequest } from '../scripts/assets/r2-sync.mjs';

const EMPTY_SHA = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const hex = (value) => crypto.createHash('sha256').update(value).digest('hex');
const hmac = (key, value) => crypto.createHmac('sha256', key).update(value).digest();

/** Independent AWS-documented SigV4 derivation used as the reference. */
function referenceSignature(canonicalRequest, amzDate, region, service, secret) {
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, hex(canonicalRequest)].join('\n');
  const kDate = hmac(`AWS4${secret}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  return { stringToSign, signature: hmac(kSigning, stringToSign).toString('hex') };
}

test('reference implementation matches the published AWS SigV4 get-vanilla vector', () => {
  const canonicalRequest = [
    'GET', '/', '',
    'host:example.amazonaws.com', 'x-amz-date:20150830T123600Z', '',
    'host;x-amz-date', EMPTY_SHA
  ].join('\n');
  const { signature } = referenceSignature(
    canonicalRequest, '20150830T123600Z', 'us-east-1', 'service',
    'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY'
  );
  assert.equal(signature, '5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31');
});

test('signRequest canonicalizes ListObjectsV2 and produces a verifiable signature', () => {
  const signed = signRequest({
    method: 'GET',
    url: 'https://examplebucket.s3.amazonaws.com/?list-type=2&prefix=a%2Fb&continuation-token=tok%20en',
    headers: {},
    payloadHash: EMPTY_SHA,
    accessKeyId: 'AKIDEXAMPLE',
    secretAccessKey: 'secret',
    regionName: 'auto',
    serviceName: 's3',
    now: new Date('2026-12-11T01:02:03Z')
  });
  assert.equal(signed.amzDate, '20261211T010203Z');
  const lines = signed.canonicalRequest.split('\n');
  const [method, uri, query] = lines;
  const headerLines = lines.slice(3).filter((line) => line.includes(':') && !line.startsWith('AWS4'));
  const signedHeaders = lines[lines.length - 2];
  const payload = lines[lines.length - 1];
  assert.equal(method, 'GET');
  assert.equal(uri, '/');
  assert.equal(query, 'continuation-token=tok%20en&list-type=2&prefix=a%2Fb');
  assert.ok(headerLines.includes('host:examplebucket.s3.amazonaws.com'), headerLines.join('|'));
  assert.ok(headerLines.some((line) => line.startsWith('x-amz-content-sha256:')), headerLines.join('|'));
  assert.ok(headerLines.includes('x-amz-date:20261211T010203Z'), headerLines.join('|'));
  assert.equal(signedHeaders, 'host;x-amz-content-sha256;x-amz-date');
  assert.equal(payload, EMPTY_SHA);

  const reference = referenceSignature(signed.canonicalRequest, signed.amzDate, 'auto', 's3', 'secret');
  assert.equal(signed.stringToSign, reference.stringToSign);
  assert.equal(signed.authorization, `AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE/20261211/auto/s3/aws4_request, SignedHeaders=${signedHeaders}, Signature=${reference.signature}`);
});

test('signRequest returns only single-line header values (regression for Headers.append)', () => {
  const signed = signRequest({
    method: 'GET',
    url: 'https://examplebucket.s3.amazonaws.com/?list-type=2&max-keys=1000',
    headers: {},
    payloadHash: EMPTY_SHA,
    accessKeyId: 'AKIDEXAMPLE',
    secretAccessKey: 'secret',
    regionName: 'auto',
    serviceName: 's3',
    now: new Date('2026-12-11T01:02:03Z')
  });
  for (const [name, value] of Object.entries(signed.headers)) {
    assert.equal(typeof value, 'string', `${name} must be a string`);
    assert.doesNotMatch(value, /[\r\n]/, `${name} must not contain newlines`);
  }
  assert.match(signed.authorization, /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);
  assert.doesNotMatch(signed.authorization, /[\r\n]/);
  assert.equal(signed.canonicalRequest.includes('\n'), true, 'canonical request is multiline by design');
});


// --- directory markers ------------------------------------------------------
const ROOT = '/tmp/r2-staging';
const probeMissing = () => ({ type: 'missing' });
const probeFile = (size, sha256) => () => ({ type: 'file', size, sha256 });
const probeDirectory = () => ({ type: 'directory' });

test('directory markers are detected by their trailing slash', () => {
  for (const key of ['characters/', 'characters/dynamic_splashart/', 'skills/', 'test/']) {
    assert.equal(isDirectoryMarker(key), true, key);
  }
  for (const key of ['characters', 'test/example.jpg', '/', '']) {
    assert.equal(isDirectoryMarker(key), false, key);
  }
  assert.equal(classifyObject({ key: 'characters/', size: 0, etag: '' }, []), 'DIRECTORY MARKER');
});

test('directory markers are metadata, not downloads', () => {
  for (const key of ['characters/', 'characters/dynamic_splashart/', 'skills/', 'test/']) {
    const plan = planStagingAction({ key, size: 0, etag: '' }, ROOT, probeMissing);
    assert.equal(plan.action, 'directory-marker', key);
    assert.equal(plan.target, path.join(ROOT, ...key.split('/').filter(Boolean)), key);
  }
});

test('nested objects download while markers create their directories', () => {
  const nested = planStagingAction({ key: 'characters/dynamic_splashart/Andoni_idle.webp', size: 10, etag: 'a'.repeat(64) }, ROOT, probeMissing);
  assert.equal(nested.action, 'download');
  assert.equal(nested.target, path.join(ROOT, 'characters', 'dynamic_splashart', 'Andoni_idle.webp'));

  const skill = planStagingAction({ key: 'skills/basic_attack/example.png', size: 10, etag: 'b'.repeat(64) }, ROOT, probeMissing);
  assert.equal(skill.action, 'download');
  assert.equal(skill.target, path.join(ROOT, 'skills', 'basic_attack', 'example.png'));

  const marker = planStagingAction({ key: 'test/', size: 0, etag: '' }, ROOT, probeMissing);
  assert.equal(marker.action, 'directory-marker');
  const file = planStagingAction({ key: 'test/example.jpg', size: 10, etag: 'c'.repeat(64) }, ROOT, probeMissing);
  assert.equal(file.action, 'download');
  assert.equal(file.target, path.join(ROOT, 'test', 'example.jpg'));
});

test('existing staging paths are preserved: identical skipped, differing conflicted', () => {
  const object = { key: 'characters/a.webp', size: 5, etag: 'd'.repeat(64) };
  assert.equal(planStagingAction(object, ROOT, probeFile(5, 'd'.repeat(64))).action, 'skip-identical');
  const conflict = planStagingAction(object, ROOT, probeFile(7, 'e'.repeat(64)));
  assert.equal(conflict.action, 'conflict');
  assert.match(conflict.reason, /different content/);
  const fileWithSameSizeOnly = planStagingAction({ key: 'x.png', size: 5, etag: '' }, ROOT, probeFile(5, 'f'.repeat(64)));
  assert.equal(fileWithSameSizeOnly.action, 'skip-identical');
});

test('a directory at a file target or a file at a directory target conflicts safely', () => {
  const atDirectory = planStagingAction({ key: 'characters/a.webp', size: 5, etag: 'd'.repeat(64) }, ROOT, probeDirectory);
  assert.equal(atDirectory.action, 'conflict');
  assert.match(atDirectory.reason, /directory/);
});

test('unsafe keys are rejected and empty non-marker objects are invalid', () => {
  assert.throws(() => planStagingAction({ key: '../escape.png', size: 1, etag: 'a' }, ROOT, probeMissing));
  assert.throws(() => planStagingAction({ key: '/absolute.png', size: 1, etag: 'a' }, ROOT, probeMissing));
  const empty = planStagingAction({ key: 'skills/empty.png', size: 0, etag: '' }, ROOT, probeMissing);
  assert.equal(empty.action, 'invalid-empty-object');
});
