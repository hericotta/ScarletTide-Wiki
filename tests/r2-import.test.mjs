import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';

import { classifyObject, missingCredentials, parseListObjects, stagingPathForKey } from '../scripts/assets/r2-import.mjs';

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
