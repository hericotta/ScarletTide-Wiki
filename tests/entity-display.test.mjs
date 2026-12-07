import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ENTITY_CATEGORIES,
  ENTITY_PLACEHOLDERS,
  placeholderFor
} from '../src/lib/entity-display.ts';

test('all seven entity categories have distinct placeholder identities', () => {
  assert.equal(ENTITY_CATEGORIES.length, 7);
  const icons = new Set(ENTITY_CATEGORIES.map((category) => ENTITY_PLACEHOLDERS[category].icon));
  assert.equal(icons.size, ENTITY_CATEGORIES.length);
  for (const category of ENTITY_CATEGORIES) {
    assert.equal(placeholderFor(category), ENTITY_PLACEHOLDERS[category]);
    assert.ok(ENTITY_PLACEHOLDERS[category].accent.includes('border-'));
    assert.ok(ENTITY_PLACEHOLDERS[category].label.length > 0);
  }
});

test('unknown categories fall back to the item placeholder', () => {
  assert.equal(placeholderFor('unknown').label, ENTITY_PLACEHOLDERS.item.label);
  assert.equal(placeholderFor(null).label, ENTITY_PLACEHOLDERS.item.label);
});
