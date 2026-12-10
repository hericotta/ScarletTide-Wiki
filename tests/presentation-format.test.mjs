import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

register('./ts-extension-hook.mjs', import.meta.url);

const { formatBirthday, formatNumber, formatPermilleAsPercent, formatTimestamp, formatTypedValue, rarityLabel } = await import(
  '../src/lib/format.ts'
);
const { activeBreak, breakBonusStats } = await import('../src/lib/ascension.ts');
const { attributeForField, attributeForType, formatAttributeField, formatAttributeType } = await import(
  '../src/lib/attribute-registry.ts'
);
const {
  enemyElementLabel,
  equipmentPositionLabel,
  itemTypeLabel,
  localizeEnumTokens,
  localizeSearchSubtitle,
  skillTypeLabel
} = await import('../src/lib/enum-display.ts');
const { t } = await import('../src/lib/i18n.ts');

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
  assert.equal(formatBirthday('12.7', 'en'), 'December 7');
  assert.equal(formatBirthday('12.7', 'vi'), '7 tháng 12');
  assert.equal(formatBirthday('2.10', 'en'), 'February 10');
  assert.equal(formatBirthday('2.10', 'vi'), '10 tháng 2');
  assert.equal(formatBirthday('13.40', 'en'), '—');
  assert.equal(formatBirthday(null, 'en'), '—');
  assert.equal(formatBirthday('2', 'en'), '—');
});

test('attribute fields resolve names and permille units', () => {
  assert.deepEqual(attributeForField('AttrTypeHp'), { key: 'attr.hp', unit: 'flat', category: 'core', verified: true });
  assert.deepEqual(attributeForField('AttrTypeCriDmgMil'), {
    key: 'attr.criDmg',
    unit: 'permille',
    category: 'rate',
    verified: true
  });
  assert.deepEqual(attributeForField('criMil'), { key: 'attr.cri', unit: 'permille', category: 'rate', verified: true });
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
  assert.deepEqual(attributeForType(1), { key: 'attr.atk', unit: 'flat', category: 'core', verified: true });
  assert.deepEqual(attributeForType(10), { key: 'attr.criDmg', unit: 'permille', category: 'rate', verified: true });
  assert.deepEqual(attributeForType(13), { key: 'attr.pierceStr', unit: 'permille', category: 'rate', verified: true });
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

test('timestamps format per locale and invalid values hide (UX-013)', () => {
  const en = formatTimestamp('2026-12-09T15:56:10.615Z', 'en');
  assert.ok(en && en.includes('2026'));
  const vi = formatTimestamp('2026-12-09T15:56:10.615Z', 'vi');
  assert.ok(vi && vi.includes('2026'));
  assert.notEqual(en, vi);
  assert.equal(formatTimestamp(null, 'en'), null);
  assert.equal(formatTimestamp('', 'en'), null);
  assert.equal(formatTimestamp('not-a-date', 'en'), null);
});

test('missing translation keys never render the raw key (UX-021 F-01)', () => {
  assert.equal(t('en', 'attr.doesNotExist'), 'Unverified');
  assert.equal(t('vi', 'attr.doesNotExist'), 'Chưa xác minh');
  assert.equal(t('zh', 'attr.doesNotExist'), '未验证');
  assert.equal(t('fr', 'attr.doesNotExist'), '—');
  assert.equal(t('en', 'attr.hp'), 'HP');
});

test('search subtitles localize known type tokens only (UX-021 F-04)', () => {
  assert.equal(localizeSearchSubtitle('en', 'SkillTypeAttack · Rydon_Attack_1'), 'Attack skill · Rydon_Attack_1');
  assert.equal(localizeSearchSubtitle('vi', 'SkillTypeHeal · X'), 'Kỹ năng hồi phục · X');
  assert.equal(localizeSearchSubtitle('en', 'Hero · Rydon_Data'), 'Hero · Rydon_Data');
  assert.equal(localizeSearchSubtitle('en', null), '');
  assert.equal(localizeSearchSubtitle('en', ''), '');
});

test('enum token replacement localizes prose excerpts without touching other text', () => {
  assert.equal(localizeEnumTokens('en', 'Staff SkillTypeAttack deals damage'), 'Staff Attack skill deals damage');
  assert.equal(localizeEnumTokens('vi', '木杖 SkillTypeHeal'), '木杖 Kỹ năng hồi phục');
  assert.equal(localizeEnumTokens('en', 'plain text'), 'plain text');
  assert.equal(localizeEnumTokens('en', null), '');
});

test('unverified enemy elements never invent a name', () => {
  assert.equal(enemyElementLabel('en', 1), 'Unverified element');
  assert.equal(enemyElementLabel('vi', 3), 'Nguyên tố chưa xác minh');
});

test('rarity renders repeated stars without a numeric prefix (global rule)', () => {
  assert.equal(rarityLabel(1), '★');
  assert.equal(rarityLabel(3), '★★★');
  assert.equal(rarityLabel(5), '★★★★★');
  assert.equal(rarityLabel(6), '★★★★★★');
  assert.equal(rarityLabel(null), '—');
});

test('ascension bonuses follow the active break milestone without interpolation', () => {
  const breaks = [
    { BreakLevel: 1, HeroLevelUpLimit: 30, AttrTypeHp: 0, AttrTypeAtt: 0 },
    { BreakLevel: 2, HeroLevelUpLimit: 40, AttrTypeHp: 262, AttrTypeAtt: 17 },
    { BreakLevel: 3, HeroLevelUpLimit: 50, AttrTypeHp: 524, AttrTypeAtt: 34 }
  ];
  assert.equal(activeBreak(breaks, 25)?.BreakLevel, 1);
  assert.equal(activeBreak(breaks, 31)?.BreakLevel, 2);
  assert.equal(activeBreak(breaks, 45)?.BreakLevel, 3);
  assert.equal(activeBreak(breaks, 50)?.BreakLevel, 3);
  assert.equal(activeBreak(breaks, 99)?.BreakLevel, 3);
  assert.deepEqual(breakBonusStats(breaks, 25, 'en'), []);
  const at31 = breakBonusStats(breaks, 31, 'en');
  assert.ok(at31.some((s) => s.label === 'HP' && s.value === '+262'));
  assert.ok(at31.some((s) => s.label === 'ATK' && s.value === '+17'));
  assert.deepEqual(breakBonusStats(breaks, 39, 'en'), at31, 'no interpolation between milestones');
});
