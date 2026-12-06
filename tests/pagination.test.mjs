import assert from 'node:assert/strict';
import test from 'node:test';
import { buildQuery, pageHref, paginate } from '../src/lib/pagination.ts';

test('paginate clamps pages and reports ranges', () => {
  const items = Array.from({ length: 25 }, (_, index) => index + 1);
  const first = paginate(items, null, 10);
  assert.deepEqual(first.items, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(first.page, 1);
  assert.equal(first.totalPages, 3);
  assert.equal(first.from, 1);
  assert.equal(first.to, 10);

  const clamped = paginate(items, '99', 10);
  assert.equal(clamped.page, 3);
  assert.deepEqual(clamped.items, [21, 22, 23, 24, 25]);
  assert.equal(clamped.from, 21);
  assert.equal(clamped.to, 25);

  const invalid = paginate(items, 'nope', 10);
  assert.equal(invalid.page, 1);
});

test('paginate handles empty lists without inventing a page', () => {
  const result = paginate([], 5, 10);
  assert.equal(result.page, 1);
  assert.equal(result.totalPages, 1);
  assert.equal(result.from, 0);
  assert.equal(result.to, 0);
  assert.deepEqual(result.items, []);
});

test('pageHref preserves existing filters', () => {
  const url = new URL('https://example.test/characters?q=Zero&rarity=5&page=2');
  assert.equal(pageHref(url, 3), '/characters?q=Zero&rarity=5&page=3');
});

test('buildQuery updates and removes empty parameters', () => {
  const url = new URL('https://example.test/items?tab=source&q=old&page=4');
  assert.equal(
    buildQuery(url, { q: 'new value', type: 'material', page: null }),
    '?tab=source&q=new+value&type=material'
  );
  assert.equal(buildQuery(new URL('https://example.test/items'), {}), '');
});
