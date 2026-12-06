import assert from 'node:assert/strict';
import test from 'node:test';
import { matchCrowdinSnapshot } from '../src/lib/server/crowdin.js';

test('Crowdin translations match by identifier or unique source text', () => {
  const result = matchCrowdinSnapshot({
    strings: [
      { id: 1, identifier: 'NameA', text: '甲' },
      { id: 2, identifier: 'not-a-key', text: '乙' },
      { id: 3, identifier: 'not-a-key', text: '丙' }
    ],
    translations: [
      { stringId: 1, text: 'A-new' },
      { stringId: 2, text: 'B-new' },
      { stringId: 3, text: 'C1' },
      { stringId: 3, text: 'C2' }
    ],
    zhMap: { NameA: '甲', NameB: '乙', NameC: '丙' },
    viMap: { NameA: 'A-old', NameB: 'B-new', NameC: null }
  });

  assert.equal(result.strings, 3);
  assert.equal(result.translations, 4);
  assert.equal(result.matchedStrings, 3);
  assert.equal(result.matchedKeys, 3);
  assert.equal(result.changed, 1);
  assert.equal(result.unchanged, 1);
  assert.equal(result.ambiguous, 1);

  const changed = result.samples.find((sample) => sample.key === 'NameA');
  assert.deepEqual(changed, { key: 'NameA', current: 'A-old', next: 'A-new', status: 'changed' });
  const ambiguous = result.samples.find((sample) => sample.key === 'NameC');
  assert.equal(ambiguous.status, 'ambiguous');
  assert.deepEqual(ambiguous.options.sort(), ['C1', 'C2']);
});

test('ambiguous source text is not matched to an arbitrary key', () => {
  const result = matchCrowdinSnapshot({
    strings: [{ id: 1, identifier: 'unknown', text: '同文' }],
    translations: [{ stringId: 1, text: 'translated' }],
    zhMap: { Same1: '同文', Same2: '同文' },
    viMap: {}
  });
  assert.equal(result.matchedStrings, 0);
  assert.equal(result.unmatchedStrings, 1);
  assert.equal(result.changed, 0);
});

test('a translation that fills a missing VI value is reported as new', () => {
  const result = matchCrowdinSnapshot({
    strings: [{ id: 1, identifier: 'NameA', text: '甲' }],
    translations: [{ stringId: 1, text: 'A-new' }],
    zhMap: { NameA: '甲' },
    viMap: {}
  });
  assert.equal(result.changed, 1);
  assert.equal(result.samples[0].status, 'new');
  assert.equal(result.samples[0].current, null);
});
