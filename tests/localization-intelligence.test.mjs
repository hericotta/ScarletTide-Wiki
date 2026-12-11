import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), 'utf8'));
}

test('intelligence generator check mode matches committed artifacts', () => {
  const result = spawnSync(
    process.execPath,
    ['scripts/localization/build-intelligence.mjs', '--check'],
    {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 120_000
    }
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /INTELLIGENCE_CHECK_PASS/);
});

test('corpus contains only translated and final targets and excludes source echoes', () => {
  const corpus = readJson('data/localization/intelligence/vi-corpus.json');
  assert.equal(corpus.segments.length, 1370);
  assert.deepEqual(corpus.stats.byFile['/StringCn_zh-Hans.textmap.json'], {
    units: 10396,
    translated: 1196,
    final: 17,
    needsTranslation: 9183,
    needsTranslationTargetEchoesSource: 9183,
    needsTranslationOtherTargets: 0,
    approvedAttrYes: 17
  });
  assert.equal(corpus.stats.untranslated, 11859);
  assert.equal(corpus.stats.untranslatedTargetEchoesSource, 11859);
  assert.equal(corpus.stats.untranslatedOtherTargets, 0);
  assert.deepEqual(corpus.stats.byFile['/ScarletTide-ZeroEra-GameTables/SdUnit.json'], {
    units: 1645,
    translated: 25,
    final: 0,
    needsTranslation: 1620,
    needsTranslationTargetEchoesSource: 1620,
    needsTranslationOtherTargets: 0,
    approvedAttrYes: 0
  });
  assert.equal(corpus.stats.byFile['/ScarletTide-ZeroEra-GameTables/Buff.json'].translated, 64);
  assert.equal(
    corpus.stats.byFile['/ScarletTide-ZeroEra-GameTables/ShipCabinSpot.json'].translated,
    0
  );
  assert.equal(
    corpus.stats.byFile['/ScarletTide-ZeroEra-GameTables/LetterTemplate.json'].translated,
    0
  );
  assert.equal(corpus.segments.filter((segment) => segment.state === 'translated').length, 1353);
  assert.equal(corpus.segments.filter((segment) => segment.state === 'final').length, 17);
  assert.equal(
    corpus.segments.some((segment) => segment.key === '"CabinLine.Text.5001010"'),
    false
  );
});

test('style metrics preserve technical findings without promoting them', () => {
  const metrics = readJson('data/localization/intelligence/vi-style-metrics.json');
  assert.deepEqual(metrics.corpusStates, { translated: 1353, final: 17 });
  assert.equal(metrics.prose.segments, 1172);
  assert.equal(metrics.prose.lengthRatio, 3.782);
  assert.equal(metrics.qualitySignals.placeholderMismatches.count, 4);
  const placeholderKeys = metrics.qualitySignals.placeholderMismatches.examples.map(
    (example) => example.key
  );
  for (const key of [
    'CookLevelUpgrade_Des',
    'CraftLevelUpgrade_Des',
    'CropLevelUpgrade_Des',
    '"UI.SDeck.Desc.Serval7"'
  ]) {
    assert.ok(placeholderKeys.includes(key), `missing placeholder finding for ${key}`);
  }
  assert.equal(metrics.qualitySignals.punctuationOnlyTargets.count, 1);
  assert.equal(
    metrics.qualitySignals.punctuationOnlyTargets.examples[0].key,
    '"AvgSummary.3002bb"'
  );
  assert.equal(metrics.qualitySignals.suspiciousShortTargets.count, 1);
  assert.equal(metrics.qualitySignals.hanInTarget.count, 20);
  assert.equal(metrics.qualitySignals.targetEqualsSource.count, 183);
  assert.equal(metrics.qualitySignals.digitMultisetMismatches.count, 35);
  assert.equal(metrics.qualitySignals.unexplainedDigitMismatches.count, 19);
  assert.equal(metrics.qualitySignals.unexplainedDigitMismatches.nonCommentCount, 17);
  assert.equal(metrics.addressTerms[0].term, 'cậu');
  assert.equal(metrics.addressTerms[0].occurrences, 84);
});

test('coverage keeps the export mismatches visible instead of smoothing them', () => {
  const coverage = readJson('data/localization/intelligence/coverage.json');
  // The XLIFF side is the stable evidence; the repository export side moves with
  // every Crowdin sync, so the test asserts the invariant (a check is never
  // reported PASS when expected and observed differ) instead of pinning a live count.
  assert.deepEqual(
    coverage.crossChecks.map((check) => check.expected),
    [1213, 1370, 157]
  );
  for (const check of coverage.crossChecks) {
    assert.equal(
      check.status,
      check.expected === check.observed ? 'PASS' : 'MISMATCH',
      `${check.check}: status must reflect expected vs observed`
    );
  }
  assert.equal(coverage.xliff.totals.needsTranslationTargetEchoesSource, 11859);
  assert.equal(coverage.xliff.totals.needsTranslationOtherTargets, 0);

  const vi = coverage.repositoryExports.find((entry) => entry.directory === 'vi-VN');
  assert.equal(vi.duplicateOf, 'vi');
  assert.ok(vi.textmap.nonEmpty > 0);
  assert.ok(vi.gameTables.nonEmpty > 0);

  const en = coverage.repositoryExports.find((entry) => entry.directory === 'en-US');
  assert.equal(en.duplicateOf, 'en');
  assert.ok(en.textmap.nonEmpty > 0);
  assert.ok(en.gameTables.nonEmpty > 0);
});

test('candidate snapshot is state-based, stratified, and retains verified pilot strings', () => {
  const candidates = readJson('data/localization/candidates/vi-untranslated-candidates.json');
  assert.equal(candidates.selection.selected, 200);
  assert.equal(candidates.selection.eligibleBeforeLimit, 8664);
  assert.deepEqual(candidates.selection.buckets, {
    'short-label': 50,
    medium: 50,
    long: 50,
    placeholder: 50
  });
  assert.equal(candidates.pilotCandidates.length, 20);
  assert.equal(candidates.pilotCandidates[0].stringId, 1085);
  for (const candidate of candidates.candidates) {
    assert.ok(Number.isInteger(candidate.stringId) && candidate.stringId > 0);
    assert.ok(candidate.key.length > 0);
    assert.ok(candidate.source.length > 0);
    assert.equal(candidate.snapshotState, 'needs-translation');
  }
  assert.equal(candidates.candidates.find((item) => item.stringId === 953).source, '约好了就要准时！拉钩的事，我都记着呢~');
  assert.equal(candidates.candidates.find((item) => item.stringId === 1087).source, '衣服');
  assert.equal(candidates.pilotCandidates[0].key, 'ClickAnywhereContinue');
});

test('generated artifacts contain no absolute local paths or secret material', () => {
  const files = [
    'data/localization/intelligence/vi-corpus.json',
    'data/localization/intelligence/vi-style-metrics.json',
    'data/localization/intelligence/vi-terminology-observations.json',
    'data/localization/intelligence/coverage.json',
    'data/localization/candidates/vi-untranslated-candidates.json'
  ];
  for (const relativePath of files) {
    const text = fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
    assert.equal(text.includes('/data/data/'), false, relativePath);
    assert.equal(text.includes('CROWDIN_PERSONAL_TOKEN'), false, relativePath);
    assert.equal(/ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]+/.test(text), false, relativePath);
  }
});
