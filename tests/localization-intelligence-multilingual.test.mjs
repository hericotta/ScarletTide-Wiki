import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const languages = read('data/localization/languages.json');
const enabled = (languages.project?.targetLanguages || []).map((l) => l.websiteLocale || l.crowdinId);

test('every enabled Crowdin locale has a locale profile and a candidate manifest', () => {
  assert.ok(enabled.length >= 2, 'expected enabled locales from the registry');
  for (const locale of enabled) {
    assert.ok(fs.existsSync(path.join(ROOT, `data/localization/intelligence/locale-profiles/${locale}.json`)), `missing locale profile ${locale}`);
    const manifest = read(`data/localization/candidates/${locale}/manifest.json`);
    assert.equal(manifest.locale, locale);
    assert.ok(manifest.candidateCount >= 1);
  }
  const manifest = read('data/localization/candidates/manifest.json');
  assert.deepEqual([...manifest.enabledLocales].sort(), [...enabled].sort(), 'manifest must use the dynamic registry, not a hardcoded list');
});

test('translation memory index matches the jsonl line counts', () => {
  const index = read('data/localization/intelligence/translation-memory/index.json');
  for (const locale of ['en', 'vi']) {
    const lines = fs.readFileSync(path.join(ROOT, `data/localization/intelligence/translation-memory/${locale}.jsonl`), 'utf8').trim().split('\n');
    assert.equal(lines.length, index.counts[locale], `${locale} TM count mismatch`);
    const first = JSON.parse(lines[0]);
    assert.ok(first.source && first.target && first.origin, 'TM rows carry source, target and origin');
    assert.notEqual(first.source, first.target, 'TM must not store source echoes');
  }
});

test('terminology observations never claim approval', () => {
  const terms = read('data/localization/intelligence/terminology/zeroera-terms.json');
  const statuses = [...terms.enumTerms, ...terms.frequentPhrases].map((t) => t.approvalStatus);
  assert.ok(statuses.length > 0);
  assert.ok(statuses.every((s) => !/approved$/i.test(s) || /not-glossary-approved/.test(s)), 'no repository term may be marked approved');
  assert.equal(terms.crowdinGlossaryId, 749823);
  const cri = terms.enumTerms.find((t) => t.sourceKey === 'Enum.AttrTypeCriMil');
  assert.ok(cri, 'expected verified Crit enum evidence');
  assert.equal(cri.observed['zh-CN'], '暴击');
});

test('quality rules use the API plural categories and exempt ja from the Han rule', () => {
  const rules = read('data/localization/intelligence/quality-rules/zeroera-quality-rules.json');
  assert.deepEqual(rules.pluralCategories.ru.sort(), ['few', 'many', 'one', 'other']);
  assert.deepEqual(rules.pluralCategories.ja, ['other']);
  const han = rules.technicalRules.find((r) => r.id === 'TECH-003');
  assert.deepEqual(han.exemptLocales, ['ja']);
  const total = Object.values(rules.scoring.weights).reduce((a, b) => a + b, 0);
  assert.equal(total, 100);
});

test('candidate manifests preserve ids and no candidate is approved', () => {
  for (const locale of enabled) {
    const candidates = read(`data/localization/candidates/${locale}/candidates.json`);
    const manifest = read(`data/localization/candidates/${locale}/manifest.json`);
    assert.equal(candidates.candidates.length, manifest.candidateCount);
    for (const c of candidates.candidates) {
      assert.ok(Number.isInteger(c.stringId) && c.sourceKey, 'string id and source key preserved');
      assert.ok(c.locale === locale);
      assert.notEqual(c.reviewStatus, 'approved');
      assert.ok(['pending-human-review'].includes(c.reviewStatus));
      assert.ok(c.lqa.total <= 100 && c.lqa.total >= 0);
    }
  }
  const vi = read('data/localization/candidates/vi/candidates.json');
  const replaced = vi.candidates.filter((c) => c.existing?.decision === 'replace');
  assert.ok(replaced.length >= 5, 'VI candidates should explicitly decide on defective existing strings');
  assert.ok(replaced.every((c) => c.existing.reason.length > 10), 'replacement decisions need a reason');
  assert.equal(vi.corrections.length, 7, 'batch 2 must cover the seven remaining confirmed defects');
  for (const c of vi.corrections) {
    assert.equal(c.locale, 'vi');
    assert.equal(c.kind, 'correction-of-approved-defect');
    assert.equal(c.lqa.findings.length, 0, `${c.sourceKey} fails technical checks`);
    assert.ok(c.defect.length > 5 && c.candidate.length > 5);
    assert.notEqual(c.reviewStatus, 'approved');
  }
  const ph = (text) => [...text.matchAll(/\{[A-Za-z0-9_]+\}|%[sdif]|<[^>]+>/g)].map((m) => m[0]).sort();
  for (const c of vi.corrections) {
    assert.deepEqual(ph(c.candidate), ph(c.source), `${c.sourceKey} placeholder set changed`);
  }
});

test('VI style profile is machine-readable with evidence-linked rules', () => {
  const profile = read('data/localization/intelligence/vi-style-profile.json');
  assert.ok(profile.rules.length >= 5);
  assert.ok(profile.rules.some((r) => r.id === 'VI-R01' && /defective/i.test(r.rule)));
  assert.ok(profile.evidence.corpus.endsWith('vi-corpus.json'));
});

test('intelligence and candidate builds are reproducible', () => {
  for (const script of ['scripts/localization/build-multilingual-intelligence.mjs', 'scripts/localization/build-candidate-seed.mjs']) {
    const result = spawnSync(process.execPath, [path.join(ROOT, script), '--check'], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(result.status, 0, `${script} --check failed: ${result.stderr || result.stdout}`);
  }
});
