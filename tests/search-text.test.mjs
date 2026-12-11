import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

register('./ts-extension-hook.mjs', import.meta.url);

const { searchText } = await import('../src/lib/search-text.ts');

test('searchText joins defined fields, skips falsy values, and lowercases', () => {
  assert.equal(searchText([1, 'Alpha', undefined, null, '', 'Beta']), '1 alpha beta');
  assert.equal(searchText([]), '');
  assert.equal(searchText(['Tiếng Việt']), 'tiếng việt');
  assert.equal(searchText([0, false]), '');
});
