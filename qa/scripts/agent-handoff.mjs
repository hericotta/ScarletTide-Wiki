#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config/qa.config.mjs';
import { readJson, exists, writeText } from '../src/lib/fs-utils.mjs';

const reportDir = process.argv[2] ? path.resolve(process.argv[2]) : config.report.latest;
const bugsFile = path.join(reportDir, 'bugs.json');
if (!exists(bugsFile)) {
  console.error(`No bugs.json in ${reportDir}. Run the QA suite first or pass a report directory.`);
  process.exit(1);
}

const bugs = readJson(bugsFile, { bugs: [], summary: {} });
const reportFile = path.join(reportDir, 'report.md');
const report = exists(reportFile) ? fs.readFileSync(reportFile, 'utf8') : '';
const runId = /Run ID:\*\*\s*`([^`]+)`/.exec(report)?.[1] ?? path.basename(reportDir);
const severityRank = { P0: 0, P1: 1, P2: 2, P3: 3, P4: 4 };
const statusRank = { confirmed: 0, 'test-failure': 1, potential: 2 };
const items = [...(bugs.bugs ?? [])].sort(
  (a, b) =>
    (severityRank[a.severity] ?? 9) - (severityRank[b.severity] ?? 9) ||
    (statusRank[a.classification] ?? 9) - (statusRank[b.classification] ?? 9) ||
    String(a.id).localeCompare(String(b.id))
);

const lines = [
  '# Coding-Agent Handoff',
  '',
  `- **QA run:** \`${runId}\``,
  `- **Report directory:** \`${reportDir}\``,
  `- **Generated:** ${new Date().toISOString()}`,
  `- **Summary:** ${bugs.summary?.total ?? items.length} item(s) · ${bugs.summary?.confirmed ?? 0} confirmed · ${bugs.summary?.potential ?? 0} potential · ${bugs.summary?.testFailures ?? 0} test failure(s)`,
  '',
  '> Read `qa/QA_RULES.md` and `qa/AGENT_WORKFLOW.md` before editing. This brief is not permission to deploy or to touch production data.',
  '',
  '## Prioritized work'
];

if (!items.length) {
  lines.push('', 'No actionable bug was recorded. Do not invent work; review blocked/not-tested areas in `report.md` first.');
} else {
  for (const bug of items) {
    lines.push(
      '',
      `### ${bug.id} · ${bug.severity ?? 'P?'} · ${bug.classification ?? 'unknown'}`,
      '',
      `- **Title:** ${bug.title ?? '(untitled)'}`,
      `- **Fingerprint:** \`${bug.fingerprint ?? 'n/a'}\``,
      `- **Category:** ${bug.category ?? 'n/a'}`,
      `- **Verification:** \`${bug.agentTask?.verificationCommand ?? 'n/a'}\``,
      `- **Candidate files:** ${(bug.agentTask?.candidateFiles ?? []).map((file) => `\`${file}\``).join(', ') || 'to be located'}`
    );
    if (bug.agentTask?.scope) lines.push(`- **Scope:** ${bug.agentTask.scope}`);
    if (bug.evidence?.urls?.length) lines.push(`- **URLs:** ${bug.evidence.urls.join(', ')}`);
    if (bug.evidence?.screenshots?.length) lines.push(`- **Screenshots:** ${bug.evidence.screenshots.join(', ')}`);
    if (bug.evidence?.traces?.length) lines.push(`- **Traces:** ${bug.evidence.traces.join(', ')}`);
    if (bug.rootCauseHint) lines.push(`- **Root-cause hint:** ${bug.rootCauseHint}`);
  }
}

lines.push(
  '',
  '## Guardrails',
  '',
  '- Reproduce first; do not weaken an assertion without confirming expected product behavior.',
  '- Never read or print `.env`, tokens, cookies, admin credentials or auth headers.',
  '- No production data write/delete/import/upload, admin CRUD, migrations or auth changes without an approved staging environment and test account.',
  '- No destructive Git commands; preserve existing worktree changes.',
  '- No commit, push or deploy without the approval gate in force for the cycle.',
  '- Re-run the affected suite and then the full local QA suite; attach the new run ID.',
  '',
  '## Definition of done',
  '',
  '- Root cause is evidenced and the fix is minimal.',
  '- A regression test covers the defect where practical.',
  '- Affected suite and full local QA pass (or the remaining blocker is documented).',
  '- `qa/reports/latest/report.md` and `bugs.json` are regenerated.',
  ''
);

const out = path.join(reportDir, 'agent-handoff.md');
writeText(out, lines.join('\n'));
console.log(out);
