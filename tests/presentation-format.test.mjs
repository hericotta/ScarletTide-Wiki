import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

register('./ts-extension-hook.mjs', import.meta.url);

const { formatBirthday, formatNumber, formatPermilleAsPercent, formatTypedValue } = await import(
  '../src/lib/format.ts'
);
const { attributeForField, attributeForType, formatAttributeField, formatAttributeType } = await import(
  '../src/lib/attribute-registry.ts'
);
const { enemyElementLabel, equipmentPositionLabel, itemTypeLabel, skillTypeLabel } = await import(
  '../src/lib/enum-display.ts'
);

test('permille converts to percent by /10 with trimmed zeros', () => {
  assert.equal(formatPermilleAsPercent(25, 'en'), '2.5%');
  assert.equal(formatPermilleAsPercent(100, 'en'), '10%');
  assert.equal(formatPermilleAsPercent(1250, 'en'), '125%');
  assert.equal(formatPermilleAsPercent(150, 'en'), '15%');
  assert.equal(formatPermilleAsPercent(0, 'en'), '0%');
  assert.equal(formatPermilleAsPercent(null, 'en'), '—');
});

test('typed values convert exactly once per declared unit', () => {
  assert.equal(formatTypedValue(25, 'percent', 'en'), '25%');
  assert.equal(formatTypedValue(0.25, 'ratio', 'en'), '25%');
  assert.equal(formatTypedValue(25, 'permille', 'en'), '2.5%');
  assert.equal(formatTypedValue(97, 'flat', 'en'), '97');
});

test('numbers respect the display locale grouping', () => {
  assert.equal(formatNumber(1234567, 'en'), '1,234,567');
  assert.equal(formatNumber(1234567, 'vi'), '1.234.567');
});

test('birthdays format month/day per locale without inventing a year', () => {
  assert.equal(formatBirthday('12.7', 'en'), '12/7');
  assert.equal(formatBirthday('12.7', 'vi'), '7/12');
  assert.equal(formatBirthday('2.10', 'en'), '2/10');
  assert.equal(formatBirthday('2.10', 'vi'), '10/2');
  assert.equal(formatBirthday('13.40', 'en'), '—');
  assert.equal(formatBirthday(null, 'en'), '—');
  assert.equal(formatBirthday('2', 'en'), '—');
});

test('attribute fields resolve names and permille units', () => {
  assert.deepEqual(attributeForField('AttrTypeHp'), { key: 'attr.hp', unit: 'flat' });
  assert.deepEqual(attributeForField('AttrTypeCriDmgMil'), { key: 'attr.criDmg', unit: 'permille' });
  assert.deepEqual(attributeForField('criMil'), { key: 'attr.cri', unit: 'permille' });
  assert.equal(attributeForField('AttrTypeSomethingElse'), null);

  const criDmg = formatAttributeField('AttrTypeCriDmgMil', 400, 'en');
  assert.equal(criDmg.label, 'CRIT DMG');
  assert.equal(criDmg.value, '40%');
  assert.equal(criDmg.known, true);

  const hp = formatAttributeField('AttrTypeHp', 194, 'vi');
  assert.equal(hp.label, 'HP');
  assert.equal(hp.value, '194');
});

test('numeric attribute types 1-13 resolve; unknown ids fall back without conversion', () => {
  assert.deepEqual(attributeForType(1), { key: 'attr.atk', unit: 'flat' });
  assert.deepEqual(attributeForType(10), { key: 'attr.criDmg', unit: 'permille' });
  assert.deepEqual(attributeForType(13), { key: 'attr.pierceStr', unit: 'permille' });
  assert.equal(attributeForType(16), null);
  assert.equal(attributeForType(5001), null);

  const suit = formatAttributeType(10, 400, 'en');
  assert.equal(suit.label, 'CRIT DMG');
  assert.equal(suit.value, '40%');

  const unknown = formatAttributeType(16, 150, 'en');
  assert.equal(unknown.known, false);
  assert.equal(unknown.label, 'Attribute');
  assert.equal(unknown.value, '150');
});

test('equipment positions 8-13 use verified slot names, others fall back', () => {
  assert.equal(equipmentPositionLabel('en', 8), 'Headwear');
  assert.equal(equipmentPositionLabel('en', 13), 'Shoes');
  assert.equal(equipmentPositionLabel('vi', 10), 'Áo trên');
  assert.equal(equipmentPositionLabel('zh', 9), '颈饰');
  assert.equal(equipmentPositionLabel('en', 99), 'Unverified slot');
  assert.equal(equipmentPositionLabel('en', null), 'Unverified slot');
});

test('skill and item type labels localize known tokens and fall back honestly', () => {
  assert.equal(skillTypeLabel('en', 'SkillTypeAttack'), 'Attack skill');
  assert.equal(skillTypeLabel('vi', 'SkillTypeHeal'), 'Kỹ năng hồi phục');
  assert.equal(skillTypeLabel('en', 'SkillTypeMystery'), 'Unverified skill type');
  assert.equal(itemTypeLabel('vi', 'Material'), 'Nguyên liệu');
  assert.equal(itemTypeLabel('en', 'EquipName'), 'Equipment');
  assert.equal(itemTypeLabel('en', '2'), 'Unverified item type');
  assert.equal(itemTypeLabel('en', null), 'Unverified item type');
});

test('unverified enemy elements never invent a name', () => {
  assert.equal(enemyElementLabel('en', 1), 'Unverified element');
  assert.equal(enemyElementLabel('vi', 3), 'Nguyên tố chưa xác minh');
});
