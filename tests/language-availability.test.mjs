import assert from 'node:assert/strict';
import test from 'node:test';

import { evaluateLanguageEligibility } from '../src/lib/language-availability.ts';
import { computeStatus } from '../scripts/localization/status-report.mjs';

const TOTAL = 13229;

test('a locale with a valid partial catalog is selectable and marked partial', () => {
  const result = evaluateLanguageEligibility({ websiteLocale: 'vi', enabled: true, usableStrings: 1187, filesPresent: 6, filesExpected: 6 }, TOTAL);
  assert.equal(result.selectable, true);
  assert.equal(result.partial, true);
  assert.equal(result.coveragePercent, 9);
  assert.equal(result.reason, 'eligible');
});

test('a fully translated locale is selectable without the partial hint', () => {
  const result = evaluateLanguageEligibility({ websiteLocale: 'en', enabled: true, usableStrings: TOTAL, filesPresent: 6, filesExpected: 6 }, TOTAL);
  assert.equal(result.selectable, true);
  assert.equal(result.partial, false);
  assert.equal(result.coveragePercent, 100);
});

test('zero usable translations stay locked even if a stale flag says selectable', () => {
  const result = evaluateLanguageEligibility({ websiteLocale: 'de', enabled: true, selectable: true, translationReady: true, usableStrings: 0, filesPresent: 6, filesExpected: 6 }, TOTAL);
  assert.equal(result.selectable, false);
  assert.equal(result.reason, 'no-usable-translations');
});

test('disabled, invalid locale ids and missing catalogs are locked', () => {
  assert.equal(evaluateLanguageEligibility({ websiteLocale: 'fr', enabled: false, usableStrings: 10 }, TOTAL).reason, 'disabled');
  assert.equal(evaluateLanguageEligibility({ websiteLocale: 'not a locale!', enabled: true, usableStrings: 10 }, TOTAL).reason, 'invalid-locale-id');
  assert.equal(evaluateLanguageEligibility({ websiteLocale: 'it', enabled: true, usableStrings: 0, filesPresent: 0, filesExpected: 6 }, TOTAL).reason, 'no-catalog');
});

test('eligibility falls back to stored readiness only when usable counts are absent', () => {
  const legacyReady = evaluateLanguageEligibility({ websiteLocale: 'ja', translationReady: true }, TOTAL);
  assert.equal(legacyReady.selectable, true);
  assert.equal(legacyReady.coveragePercent, null);
  const legacyNotReady = evaluateLanguageEligibility({ websiteLocale: 'ja', translationReady: false, selectable: false }, TOTAL);
  assert.equal(legacyNotReady.selectable, false);
});

const registry = {
  generatedAt: '2026-12-10T00:00:00Z',
  project: {
    targetLanguages: [
      { websiteLocale: 'vi', nativeName: 'Tiếng Việt', usableStrings: 1187, phrases: { total: TOTAL, approved: 1370 }, filesMissing: [] },
      { websiteLocale: 'de', nativeName: 'Deutsch', usableStrings: 0, phrases: { total: TOTAL, approved: 0 }, filesMissing: ['a', 'b'] }
    ]
  }
};
const lastSync = { generatedAt: '2026-12-09T14:34:04.975Z' };
const now = Date.parse('2026-12-10T01:00:00Z');

test('status is STALE when the registry is older than the threshold', () => {
  const status = computeStatus(registry, lastSync, { state: 'healthy' }, { now: Date.parse('2026-12-11T01:00:00Z'), staleAfterHours: 12 });
  assert.equal(status.stale, true);
  assert.equal(status.overall, 'STALE');
  assert.notEqual(status.overall, 'HEALTHY');
});

test('status is DEGRADED without a sync-agent status file, never HEALTHY', () => {
  const status = computeStatus(registry, lastSync, null, { now, staleAfterHours: 48 });
  assert.equal(status.overall, 'DEGRADED');
  assert.equal(status.apiHealth.startsWith('UNKNOWN'), true);
});

test('status is FAILED when the agent reports failure, even with a fresh registry', () => {
  const status = computeStatus(registry, lastSync, { state: 'failed', lastFailedAt: '2026-12-10T00:30:00Z' }, { now, staleAfterHours: 48 });
  assert.equal(status.overall, 'FAILED');
});

test('status is HEALTHY only with a fresh registry and a healthy agent', () => {
  const status = computeStatus(registry, lastSync, { state: 'healthy' }, { now, staleAfterHours: 48 });
  assert.equal(status.overall, 'HEALTHY');
  assert.deepEqual(status.selectorStatus, ['vi']);
  const vi = status.locales.find((l) => l.locale === 'vi');
  assert.equal(vi.missingStrings, TOTAL - 1187);
  assert.equal(vi.approvedStrings, 1370);
  assert.equal(vi.lastSuccessfulSync, '2026-12-09T14:34:04.975Z');
  assert.equal(vi.lastFailedSync, 'UNKNOWN');
  const de = status.locales.find((l) => l.locale === 'de');
  assert.equal(de.websiteAvailability, 'locked');
  assert.equal(de.invalidStrings, 2);
});
