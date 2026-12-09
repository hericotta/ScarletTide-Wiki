#!/usr/bin/env node
/* Crowdin schedule watchdog. See docs/operations/zeroera-automation-status.md */
/**
 * Crowdin schedule watchdog.
 *
 * GitHub native scheduler has missed many consecutive every-30-min star-slash-30 slots for this
 * repository while every other event type raced normally. This watchdog does
 * not dispatch anything by itself. It reads the recent Crowdin workflow runs,
 * classifies the situation, and prints a machine-readable verdict. The
 * external scheduler (if the owner authorizes one) is expected to call the
 * existing workflow with workflow_dispatch instead; this script detects
 * whether a *real* successful sync happened recently enough.
 *
 * Usage:
 *   node scripts/operations/crowdin-schedule-watchdog.mjs [--repo owner/repo] [--max-age-minutes 45]
 *   node scripts/operations/crowdin-schedule-watchdog.mjs --fixture tests/fixtures/crowdin-runs.json
 *
 * Exit codes: 0 = a real successful sync is recent, 2 = stale/missing (needs owner/external trigger).
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
function argValue(name, fallback) {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}
const repo = argValue('--repo', 'hericotta/Sisyphus-Deck');
const maxAgeMinutes = Number(argValue('--max-age-minutes', '45'));
const fixture = argValue('--fixture', '');

function loadRuns() {
  if (fixture) {
    return JSON.parse(fs.readFileSync(path.resolve(process.cwd(), fixture), 'utf8')).runs ?? [];
  }
  const result = spawnSync(
    'gh',
    [
      'run',
      'list',
      '--workflow',
      'crowdin-sync.yml',
      '--repo',
      repo,
      '--limit',
      '50',
      '--json',
      'databaseId,event,status,conclusion,createdAt,updatedAt,headSha'
    ],
    { encoding: 'utf8' }
  );
  if (result.status !== 0) {
    throw new Error(result.stderr || 'gh run list failed');
  }
  return JSON.parse(result.stdout || '[]');
}

function classify(runs, now = Date.now()) {
  const completed = runs.filter((run) => run.status === 'completed');
  const successful = completed.filter(
    (run) => run.conclusion === 'success' && run.event !== 'pull_request'
  );
  const latestSuccess = successful
    .map((run) => ({ run, at: Date.parse(run.createdAt || run.updatedAt || '') }))
    .filter((item) => Number.isFinite(item.at))
    .sort((a, b) => b.at - a.at)[0];
  const latestSchedule = runs
    .filter((run) => run.event === 'schedule')
    .map((run) => ({ run, at: Date.parse(run.createdAt || '') }))
    .filter((item) => Number.isFinite(item.at))
    .sort((a, b) => b.at - a.at)[0];
  const lastSuccessAgeMinutes = latestSuccess ? (now - latestSuccess.at) / 60000 : null;
  const scheduleAgeMinutes = latestSchedule ? (now - latestSchedule.at) / 60000 : null;
  const stale = !latestSuccess || lastSuccessAgeMinutes > maxAgeMinutes;
  return {
    generatedAt: new Date(now).toISOString(),
    maxAgeMinutes,
    latestSuccess: latestSuccess
      ? {
          id: latestSuccess.run.databaseId,
          event: latestSuccess.run.event,
          createdAt: latestSuccess.run.createdAt,
          ageMinutes: Math.round(lastSuccessAgeMinutes)
        }
      : null,
    latestSchedule: latestSchedule
      ? {
          id: latestSchedule.run.databaseId,
          createdAt: latestSchedule.run.createdAt,
          conclusion: latestSchedule.run.conclusion,
          ageMinutes: Math.round(scheduleAgeMinutes)
        }
      : null,
    stale,
    verdict: stale ? 'STALE' : 'HEALTHY',
    note: stale
      ? 'No successful Crowdin sync within the expected window. Dispatch the existing workflow (workflow_dispatch, mode=sync) from an authorized external scheduler, or wait for GitHub native schedule.'
      : 'A recent successful Crowdin sync was observed.'
  };
}

const report = classify(loadRuns());
const dispatchIfStale = args.includes('--dispatch-if-stale');
const dryRun = args.includes('--dry-run');
const dedupeWindowMinutes = Number(argValue('--dedupe-minutes', '10'));

function maybeDispatch(report) {
  if (!report.stale || !dispatchIfStale) return { dispatched: false };
  if (process.env.ZEROERA_ALLOW_AUTO_DISPATCH !== '1') {
    return { dispatched: false, reason: 'ZEROERA_ALLOW_AUTO_DISPATCH is not 1' };
  }
  const runs = loadRuns();
  const now = Date.now();
  const recent = runs.filter((run) => {
    if (run.event === 'pull_request') return false;
    const at = Date.parse(run.createdAt || '');
    return Number.isFinite(at) && now - at < dedupeWindowMinutes * 60000;
  });
  if (recent.length > 0) {
    return { dispatched: false, reason: `recent run exists within ${dedupeWindowMinutes}m dedupe window`, recentRunId: recent[0].databaseId };
  }
  if (dryRun) return { dispatched: false, dryRun: true, wouldDispatch: 'crowdin-sync.yml mode=sync ref=main' };
  const dispatch = spawnSync(
    'gh',
    ['workflow', 'run', 'crowdin-sync.yml', '--repo', repo, '--ref', 'main', '-f', 'mode=sync'],
    { encoding: 'utf8' }
  );
  if (dispatch.status !== 0) {
    return { dispatched: false, error: (dispatch.stderr || 'gh workflow run failed').trim().slice(0, 500) };
  }
  const after = loadRuns();
  const created = after
    .filter((run) => run.event === 'workflow_dispatch')
    .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))[0];
  return {
    dispatched: true,
    runId: created?.databaseId ?? null,
    runUrl: created?.databaseId ? `https://github.com/${repo}/actions/runs/${created.databaseId}` : null,
    stdout: (dispatch.stdout || '').trim().slice(0, 500)
  };
}

report.dispatch = maybeDispatch(report);
if (report.dispatch.dispatched) report.verdict = 'RECOVERING';
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.stale && !report.dispatch.dispatched ? 2 : 0;
