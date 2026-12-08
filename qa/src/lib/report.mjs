import fs from 'node:fs';
import path from 'node:path';
import { config } from '../../config/qa.config.mjs';
import { ensureDir, copyDir, rmDir, relativeTo, writeText } from './fs-utils.mjs';
import { redactSecrets, redactString, safeJson } from './security.mjs';

const STATUS_LABELS = {
  passed: 'Passed',
  failed: 'Failed',
  skipped: 'Skipped',
  blocked: 'Blocked'
};

const MODULES = [
  { key: 'characters', label: 'Characters', countKey: 'characters', matchers: [/^CHAR-/, /^DET-001$/, /^DET-009$/] },
  { key: 'equipment', label: 'Equipment', countKey: 'equipment', matchers: [/^EQUIP-/, /^DET-002$/] },
  { key: 'items', label: 'Items and source items', countKey: 'items', matchers: [/^ITEM-/, /^DET-003$/, /^DET-008$/] },
  { key: 'enemies', label: 'Enemies', countKey: 'enemies', matchers: [/^ENEMY-/, /^DET-004$/] },
  { key: 'story', label: 'Story', countKey: 'story', matchers: [/^STORY-/, /^DET-005$/] },
  { key: 'tide-scars', label: 'Tide Scars', countKey: 'tidemarks', matchers: [/^TIDE-/, /^DET-006$/] },
  { key: 'stages', label: 'Stages', countKey: 'stages', matchers: [/^DET-007$/] },
  { key: 'skills', label: 'Skills', countKey: 'skills', matchers: [/^SKILL-/] },
  { key: 'buffs', label: 'Buffs', countKey: 'buffs', matchers: [/^BUFF-/] },
  { key: 'drops', label: 'Drops', countKey: 'drops', matchers: [/^DROP-/] },
  { key: 'recipes', label: 'Recipes', countKey: 'recipes', matchers: [/^RECIPE-/] },
  { key: 'database', label: 'Database and raw API', countKey: 'tables', matchers: [/^DB-/, /^API-00[1-3]$/] },
  { key: 'search', label: 'Search', countKey: 'searchDocs', matchers: [/^SRCH-/] },
  { key: 'navigation', label: 'Navigation and shell', countKey: null, matchers: [/^NAV-/] },
  { key: 'i18n', label: 'Locales (vi/zh/en)', countKey: null, matchers: [/^LOC-/] },
  { key: 'responsive', label: 'Responsive behavior', countKey: null, matchers: [/^MOB-/, /^RSP-/] },
  { key: 'accessibility', label: 'Accessibility', countKey: null, matchers: [/^A11Y-/] },
  { key: 'admin', label: 'Admin safety (unauthenticated only)', countKey: null, matchers: [/^ADM-/, /^API-005$/] },
  { key: 'discovery', label: 'UI discovery', countKey: null, matchers: [/^DISC-/] },
  { key: 'production', label: 'Public production probe', countKey: null, matchers: [/^PROD-/] }
];

const STATIC_NOT_TESTED = [
  {
    area: 'Authenticated admin CRUD',
    status: 'not-tested',
    reason: 'Requires a real admin session and explicit approval; admin tests are limited to unauthenticated behavior and invalid-credential rejection in local staging.'
  },
  {
    area: 'Production data mutation, uploads and imports',
    status: 'not-tested',
    reason: 'Production writes and payload analysis are forbidden by the QA safety contract.'
  },
  {
    area: 'Real-account / OAuth / session lifecycle',
    status: 'not-tested',
    reason: 'No real accounts or credentials may be used.'
  },
  {
    area: 'Stress, load and soak testing',
    status: 'not-tested',
    reason: 'Production stress testing is forbidden; this harness is crawl-capped and rate-limited.'
  },
  {
    area: 'Pixel-perfect visual regression',
    status: 'not-tested',
    reason: 'Screenshots are captured as evidence but no visual baseline diff is implemented.'
  },
  {
    area: 'Cross-browser matrix',
    status: 'not-tested',
    reason: 'Only Chromium via Termux headless_shell is exercised locally; Playwright Chromium is used in CI.'
  },
  {
    area: 'Native mobile applications and WebView shells',
    status: 'not-tested',
    reason: 'Out of scope for the web QA suite.'
  }
];

const STATUS_TAXONOMY = [
  ['Confirmed bug', 'Reproduced with direct evidence (DOM, HTTP, console, network or deterministic assertion) and recorded as a bug.'],
  ['Potential bug', 'Observed anomaly with incomplete impact or reproduction; requires human triage before being called a bug.'],
  ['Test failed', 'An automated expectation failed. The failure must be triaged as product bug, test defect or environment issue.'],
  ['Test skipped', 'Intentionally not executed because a precondition is not applicable.'],
  ['Test blocked', 'Could not execute because an external dependency, environment or permission is unavailable.'],
  ['Not tested', 'No automated test exists or execution was prohibited by the safety contract.']
];

function escapeCell(value, limit = 180) {
  const text = String(value ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

function linkIfFile(relativePath) {
  return relativePath ? `[${path.basename(relativePath)}](${relativePath})` : '';
}

function normalizeStatus(status) {
  return ['passed', 'failed', 'skipped', 'blocked'].includes(status) ? status : 'failed';
}

export function summarizeResults(results) {
  const summary = {
    total: results.length,
    passed: 0,
    failed: 0,
    skipped: 0,
    blocked: 0,
    executed: 0,
    passRate: 0,
    durationMs: 0,
    bySuite: {},
    byViewport: {}
  };
  for (const result of results) {
    const status = normalizeStatus(result.status);
    summary[status] += 1;
    if (status === 'passed' || status === 'failed') summary.executed += 1;
    summary.durationMs += Number(result.durationMs ?? 0);
    const suite = result.suite || 'unknown';
    summary.bySuite[suite] ??= { total: 0, passed: 0, failed: 0, skipped: 0, blocked: 0 };
    summary.bySuite[suite].total += 1;
    summary.bySuite[suite][status] += 1;
    const viewport = result.viewport || 'unknown';
    summary.byViewport[viewport] ??= { total: 0, passed: 0, failed: 0, skipped: 0, blocked: 0 };
    summary.byViewport[viewport].total += 1;
    summary.byViewport[viewport][status] += 1;
  }
  summary.passRate = summary.executed ? Math.round((summary.passed / summary.executed) * 1000) / 10 : 0;
  return summary;
}

function moduleTests(module, results) {
  return results.filter((result) => module.matchers.some((matcher) => matcher.test(result.id)));
}

function moduleStatus(moduleResult) {
  if (moduleResult.total === 0) return 'not-tested';
  if (moduleResult.failed > 0) return 'issues';
  if (moduleResult.passed > 0 && moduleResult.blocked === 0 && moduleResult.skipped === 0) return 'covered';
  if (moduleResult.passed > 0) return 'covered-with-gaps';
  if (moduleResult.blocked > 0) return 'blocked';
  return 'not-tested';
}

export function buildCoverage({ results, discovery, fixtures, bugs, productionProbe }) {
  const modules = MODULES.map((module) => {
    const tests = moduleTests(module, results);
    const byStatus = { total: tests.length, passed: 0, failed: 0, skipped: 0, blocked: 0 };
    for (const test of tests) byStatus[normalizeStatus(test.status)] += 1;
    return {
      key: module.key,
      label: module.label,
      dataCount: module.countKey ? fixtures?.dataPresent?.[module.countKey] ?? null : null,
      tests: byStatus,
      status: moduleStatus(byStatus),
      testIds: tests.map((test) => test.id)
    };
  });

  const blocked = results
    .filter((result) => result.status === 'blocked' || result.status === 'skipped')
    .map((result) => ({
      id: result.id,
      name: result.name,
      suite: result.suite,
      status: result.status,
      reason: result.skippedReason || result.actual || 'No reason recorded.'
    }));

  const notTested = [
    ...STATIC_NOT_TESTED,
    {
      area: 'Production functional UI suite',
      status: productionProbe?.summary?.reachable ? 'available-not-run-in-this-mode' : 'blocked',
      reason: productionProbe?.blockedReason || 'Production functional tests are not run by the local suite.'
    },
    {
      area: 'Authenticated admin actions on production',
      status: 'forbidden',
      reason: 'Admin tests are restricted to local staging/test environments; no production auth attempt was made.'
    }
  ];

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    summary: {
      modules: modules.length,
      covered: modules.filter((module) => module.status === 'covered').length,
      coveredWithGaps: modules.filter((module) => module.status === 'covered-with-gaps').length,
      issues: modules.filter((module) => module.status === 'issues').length,
      blocked: modules.filter((module) => module.status === 'blocked').length,
      notTested: modules.filter((module) => module.status === 'not-tested').length,
      routesVisited: discovery?.summary?.pagesVisited ?? 0,
      newRoutes: discovery?.summary?.newRoutes?.length ?? 0,
      fixtures: fixtures?.dataPresent ?? {},
      adminOperations: 'blocked / not tested',
      productionWrites: 'forbidden and not tested',
      productionProbeReachable: Boolean(productionProbe?.summary?.reachable)
    },
    modules,
    routes: discovery
      ? {
          seeds: discovery.seeds?.length ?? 0,
          visited: discovery.summary?.pagesVisited ?? 0,
          desktop: discovery.summary?.desktopPages ?? 0,
          mobile: discovery.summary?.mobilePages ?? 0,
          newRoutes: discovery.newRoutes ?? [],
          crawlLimitReached: Boolean(discovery.summary?.crawlLimitReached),
          paths: (discovery.pages ?? []).map((page) => ({
            path: page.path,
            viewport: page.viewport || 'desktop',
            title: page.title,
            h1: page.h1Texts?.[0] ?? '',
            findings: page.findingCount ?? 0
          }))
        }
      : null,
    blocked,
    notTested,
    statusTaxonomy: STATUS_TAXONOMY,
    bugSummary: bugs?.summary ?? null,
    limitations: [
      'Passing automated checks do not prove the absence of bugs.',
      'Authenticated admin flows, production writes, uploads/imports and real accounts were not tested.',
      'Production probing is read-only and bounded; it is not a load or penetration test.',
      'Accessibility checks cover a subset of automated heuristics, not a full WCAG audit.'
    ]
  };
}

export function computeVerdict({ summary, bugs, productionProbe, preflight }) {
  const allBugs = bugs?.bugs ?? [];
  const confirmed = allBugs.filter((bug) => bug.status === 'confirmed');
  const critical = confirmed.filter((bug) => bug.severity === 'P0' || bug.severity === 'P1');
  if (preflight && !preflight.ok) {
    return {
      code: 'BLOCKED',
      label: 'BLOCKED — target unavailable',
      reason: `Preflight failed: ${preflight.failures?.map((item) => `${item.url} → ${item.status}`).join(', ')}`
    };
  }
  if (critical.length) {
    return {
      code: 'FAIL',
      label: 'FAIL — critical confirmed bugs',
      reason: `${critical.length} confirmed P0/P1 bug(s) recorded.`
    };
  }
  if (summary.failed > 0) {
    return {
      code: 'FAIL',
      label: 'FAIL — test failures require triage',
      reason: `${summary.failed} test(s) failed; triage is required before release confidence can be claimed.`
    };
  }
  if (productionProbe && productionProbe.summary?.blocked) {
    return {
      code: 'BLOCKED',
      label: 'BLOCKED — public production probe incomplete',
      reason: productionProbe.summary.blockedReason || productionProbe.blockedReason || 'The public production endpoint was not fully reachable for read-only probing.'
    };
  }
  if (confirmed.length) {
    return {
      code: 'PASS_WITH_DEFECTS',
      label: 'PASS (SCOPED) — confirmed non-critical defects',
      reason: `${confirmed.length} confirmed P2/P3 defect(s) remain.`
    };
  }
  if (allBugs.some((bug) => bug.status === 'test-failure' || bug.status === 'potential')) {
    return {
      code: 'PASS_WITH_WARNINGS',
      label: 'PASS (SCOPED) — warnings require triage',
      reason: 'No confirmed critical bug or failed test, but potential findings/test failures remain.'
    };
  }
  if (summary.blocked > 0) {
    return {
      code: 'PASS_WITH_BLOCKED',
      label: 'PASS (SCOPED) — blocked areas remain',
      reason: 'Executed checks passed, but blocked areas remain unverified.'
    };
  }
  return {
    code: 'PASS',
    label: 'PASS (SCOPED)',
    reason: 'All executed checks passed; unexecuted areas remain unverified. This is not a claim that the site is bug-free.'
  };
}

function renderBugDetails(bug) {
  const lines = [];
  lines.push(`### ${bug.id} — ${bug.title}`);
  lines.push('');
  lines.push(`- **Classification:** ${bug.classification}`);
  lines.push(`- **Severity:** ${bug.severity}`);
  lines.push(`- **Category:** ${bug.category}`);
  lines.push(`- **Confidence:** ${bug.confidence}`);
  lines.push(`- **Fingerprint:** \`${bug.fingerprint}\``);
  lines.push(`- **Occurrences:** ${bug.occurrences.length}`);
  if (bug.occurrences.length) {
    const occurrences = bug.occurrences
      .slice(0, 6)
      .map((occurrence) => `\`${occurrence.path || '/'}\` (${occurrence.viewport || 'unknown'}${occurrence.selector ? `, ${occurrence.selector}` : ''})`);
    lines.push(`- **Affected:** ${occurrences.join('; ')}${bug.occurrences.length > 6 ? '; …' : ''}`);
  }
  if (bug.detail) lines.push(`- **Observed:** ${bug.detail}`);
  if (bug.expected) lines.push(`- **Expected:** ${bug.expected}`);
  if (bug.actual) lines.push(`- **Actual:** ${bug.actual}`);
  if (bug.evidence?.screenshots?.length) {
    lines.push(`- **Screenshots:** ${bug.evidence.screenshots.map((shot) => linkIfFile(shot)).join(', ')}`);
  }
  if (bug.evidence?.traces?.length) {
    lines.push(`- **Traces:** ${bug.evidence.traces.map((trace) => linkIfFile(trace)).join(', ')}`);
  }
  if (bug.reproduction?.command) {
    lines.push(`- **Verification command:** \`${bug.reproduction.command}\``);
  }
  if (bug.agentTask) {
    lines.push(`- **Agent goal:** ${bug.agentTask.goal}`);
    lines.push(`- **Likely files:** ${bug.agentTask.candidateFiles.map((file) => `\`${file}\``).join(', ')}`);
    lines.push(`- **Acceptance:** ${bug.agentTask.acceptanceCriteria.join(' ')}`);
  }
  lines.push('');
  return lines.join('\n');
}

function renderTable(headers, rows) {
  if (!rows.length) return '_None._\n';
  const lines = [`| ${headers.join(' | ')} |`, `| ${headers.map(() => '---').join(' | ')} |`];
  for (const row of rows) lines.push(`| ${row.join(' | ')} |`);
  return `${lines.join('\n')}\n`;
}

function renderReport({
  runId,
  target,
  baseUrl,
  environment,
  gitState,
  results,
  summary,
  discovery,
  bugs,
  coverage,
  productionProbe,
  preflight,
  verdict,
  startedAt,
  finishedAt,
  artifacts
}) {
  const lines = [];
  lines.push('# Sisyphus-Deck QA Report');
  lines.push('');
  lines.push(`- **Run ID:** \`${runId}\``);
  lines.push(`- **Target:** ${target}`);
  lines.push(`- **Base URL:** ${baseUrl}`);
  lines.push(`- **Started:** ${startedAt}`);
  lines.push(`- **Finished:** ${finishedAt}`);
  lines.push(`- **Verdict:** **${verdict.label}**`);
  lines.push(`- **Verdict rationale:** ${verdict.reason}`);
  lines.push('');
  lines.push('> This verdict covers only the checks that actually executed. It is **not** a claim that the site is bug-free. Authenticated admin CRUD, production writes, uploads/imports, real accounts, stress testing and other blocked areas remain unverified.');
  lines.push('');

  lines.push('## 1. Summary');
  lines.push('');
  lines.push(
    renderTable(
      ['Total', 'Passed', 'Failed', 'Skipped', 'Blocked', 'Pass rate (executed)', 'Duration'],
      [
        [
          summary.total,
          summary.passed,
          summary.failed,
          summary.skipped,
          summary.blocked,
          `${summary.passRate}%`,
          `${(summary.durationMs / 1000).toFixed(1)}s`
        ]
      ]
    )
  );
  lines.push(
    renderTable(
      ['Confirmed bugs', 'Potential bugs', 'Test failures needing triage', 'Highest severity'],
      [
        [
          bugs.summary.confirmed,
          bugs.summary.potential,
          bugs.summary.testFailures,
          bugs.summary.highestSeverity
        ]
      ]
    )
  );

  lines.push('## 2. Target, environment and Git state');
  lines.push('');
  lines.push(`- **Local staging:** \`${environment.target.localBaseUrl}\``);
  lines.push(`- **Production target:** \`${environment.target.productionBaseUrl}\``);
  lines.push(`- **Node:** ${environment.runtime.node} · npm ${environment.runtime.npm} · git ${environment.runtime.git}`);
  lines.push(`- **Playwright:** ${environment.runtime.playwright} · browser mode: ${environment.browser.mode}`);
  lines.push(`- **Browser:** ${environment.browser.version || 'not reported'}`);
  lines.push(`- **Platform:** ${environment.runtime.platform}/${environment.runtime.arch} · ${environment.termux.isTermux ? `Termux ${environment.termux.version}` : 'non-Termux'}`);
  lines.push(`- **Resources:** ${environment.runtime.cpus} CPUs · ${environment.runtime.disk.freeGb} GB free disk`);
  lines.push(`- **Git branch:** \`${gitState.branch || 'unknown'}\` · HEAD \`${gitState.head.slice(0, 12)}\``);
  lines.push(`- **Git remote:** ${gitState.remote ? gitState.remote.split('\n').join(' · ') : 'not configured'}`);
  lines.push(
    `- **Working tree:** ${gitState.dirty ? 'dirty (preserved)' : 'clean'} · modified=${gitState.counts.modified}, staged=${gitState.counts.staged}, untracked=${gitState.counts.untracked}, deleted=${gitState.counts.deleted}`
  );
  lines.push(`- **Git safety:** ${gitState.note}`);
  lines.push('');

  lines.push('## 3. Confirmed bugs');
  lines.push('');
  const confirmed = bugs.bugs.filter((bug) => bug.status === 'confirmed');
  if (!confirmed.length) {
    lines.push('No confirmed bugs were recorded by the executed checks. This does not mean the site has no bugs.');
  } else {
    lines.push(
      renderTable(
        ['ID', 'Severity', 'Category', 'Title', 'Occurrences'],
        confirmed.map((bug) => [
          bug.id,
          bug.severity,
          escapeCell(bug.category, 40),
          escapeCell(bug.title, 120),
          bug.occurrences.length
        ])
      )
    );
    for (const bug of confirmed.slice(0, 20)) lines.push(renderBugDetails(bug));
    if (confirmed.length > 20) lines.push(`_${confirmed.length - 20} more confirmed bug(s) are available in \`bugs.json\`._\n`);
  }

  lines.push('## 4. Potential bugs and test failures requiring triage');
  lines.push('');
  const potential = bugs.bugs.filter((bug) => bug.status === 'potential');
  const testFailures = bugs.bugs.filter((bug) => bug.status === 'test-failure');
  if (!potential.length && !testFailures.length) {
    lines.push('No potential bugs or test failures were recorded.');
  } else {
    lines.push('### Test failures');
    lines.push('');
    lines.push(
      renderTable(
        ['ID', 'Severity', 'Test', 'Error'],
        testFailures.map((bug) => [
          bug.id,
          bug.severity,
          escapeCell(bug.title, 120),
          escapeCell(bug.detail, 160)
        ])
      )
    );
    lines.push('### Potential bugs');
    lines.push('');
    lines.push(
      renderTable(
        ['ID', 'Severity', 'Category', 'Title', 'Occurrences'],
        potential.map((bug) => [
          bug.id,
          bug.severity,
          escapeCell(bug.category, 40),
          escapeCell(bug.title, 140),
          bug.occurrences.length
        ])
      )
    );
  }

  lines.push('## 5. Skipped, blocked and not tested');
  lines.push('');
  const skippedBlocked = results.filter((result) => result.status === 'skipped' || result.status === 'blocked');
  if (skippedBlocked.length) {
    lines.push(
      renderTable(
        ['Test', 'Status', 'Reason'],
        skippedBlocked.map((result) => [
          `${result.id} — ${escapeCell(result.name, 100)}`,
          STATUS_LABELS[result.status] ?? result.status,
          escapeCell(result.skippedReason || result.actual, 220)
        ])
      )
    );
  } else {
    lines.push('_No skipped or blocked automated tests in this run._');
    lines.push('');
  }
  lines.push(
    renderTable(
      ['Area', 'Status', 'Reason'],
      coverage.notTested.map((item) => [escapeCell(item.area, 80), item.status, escapeCell(item.reason, 220)])
    )
  );

  lines.push('## 6. Coverage');
  lines.push('');
  lines.push(
    renderTable(
      ['Module / suite', 'Data records', 'Tests', 'Passed', 'Failed', 'Blocked/skipped', 'Coverage'],
      coverage.modules.map((module) => [
        escapeCell(module.label, 60),
        module.dataCount ?? '—',
        module.tests.total,
        module.tests.passed,
        module.tests.failed,
        module.tests.blocked + module.tests.skipped,
        module.status
      ])
    )
  );
  lines.push(`- **Routes visited by UI discovery:** ${coverage.summary.routesVisited} (${coverage.routes?.desktop ?? 0} desktop, ${coverage.routes?.mobile ?? 0} mobile)`);
  lines.push(`- **New routes discovered beyond seeds:** ${coverage.summary.newRoutes}`);
  if (coverage.routes?.newRoutes?.length) lines.push(`  - ${coverage.routes.newRoutes.map((route) => `\`${route}\``).join(', ')}`);
  lines.push('');

  lines.push('## 7. UI discovery');
  lines.push('');
  if (!discovery) {
    lines.push('_UI discovery was not part of this run._');
  } else {
    lines.push(
      renderTable(
        ['Pages visited', 'Desktop', 'Mobile', 'New routes', 'Findings', 'Confirmed', 'Potential', 'Crawl cap reached'],
        [
          [
            discovery.summary.pagesVisited,
            discovery.summary.desktopPages,
            discovery.summary.mobilePages,
            discovery.newRoutes.length,
            discovery.summary.findings,
            discovery.summary.confirmedFindings,
            discovery.summary.potentialFindings,
            discovery.summary.crawlLimitReached ? 'yes' : 'no'
          ]
        ]
      )
    );
    const pageFindings = discovery.pages
      .filter((page) => (page.findingCount ?? 0) > 0)
      .slice(0, 25);
    if (pageFindings.length) {
      lines.push(
        renderTable(
          ['Route', 'Viewport', 'Status', 'Findings', 'Confirmed'],
          pageFindings.map((page) => [
            `\`${page.path}\``,
            page.viewport || 'desktop',
            page.status,
            page.findingCount,
            page.confirmedCount
          ])
        )
      );
    } else {
      lines.push('_No discovery anomalies were recorded._');
      lines.push('');
    }
    lines.push(`Full route inventory: [discovery.json](discovery.json).`);
    lines.push('');
  }

  lines.push('## 8. Production probe');
  lines.push('');
  if (!productionProbe || productionProbe.enabled === false) {
    lines.push('_Production probe was not run in this mode._');
  } else {
    lines.push(`- **URL:** ${productionProbe.baseUrl}`);
    lines.push(`- **Reachable:** ${productionProbe.summary.reachable ? 'yes' : 'no'}`);
    lines.push(`- **Root status:** ${productionProbe.summary.rootStatus || 'network error'}`);
    if (productionProbe.summary.dns) {
      const dns = productionProbe.summary.dns;
      lines.push(
        `- **DNS:** ${dns.status === 'ok' ? `resolved in ${dns.durationMs}ms (${dns.addresses.map((entry) => entry.address).join(', ')})` : `FAILED in ${dns.durationMs}ms: ${dns.error}`}`
      );
    }
    if (productionProbe.summary.partial) lines.push(`- **Partial availability:** yes (${productionProbe.summary.blockedProbes?.length ?? 0} probe(s) blocked)`);
    if (productionProbe.summary.blockedProbes?.length) {
      lines.push(`- **Blocked probes:** ${productionProbe.summary.blockedProbes.map((probe) => `\`${probe.path}\` → ${probe.status || 'network error'}`).join(', ')}`);
    }
    if (productionProbe.summary.failedProbes?.length) {
      lines.push(`- **Failed probes:** ${productionProbe.summary.failedProbes.map((probe) => `\`${probe.path}\` → ${probe.status || 'network error'}`).join(', ')}`);
    }
    if (productionProbe.summary.slowProbes?.length) {
      lines.push(`- **Slow probes (> ${productionProbe.summary.slowResponseMs}ms):** ${productionProbe.summary.slowProbes.map((probe) => `\`${probe.path}\` ${probe.durationMs}ms`).join(', ')}`);
    }
    if (productionProbe.blockedReason) lines.push(`- **Blocker:** ${productionProbe.blockedReason}`);
    lines.push('');
    lines.push(
      renderTable(
        ['Probe', 'Status', 'Duration', 'Title / excerpt'],
        productionProbe.probes.map((probe) => [
          `\`${probe.path}\``,
          probe.status || 'network error',
          `${probe.durationMs}ms`,
          escapeCell(probe.title || probe.textExcerpt || '', 160)
        ])
      )
    );
    lines.push(`Full probe data: [production-probe.json](production-probe.json).`);
    lines.push('');
  }

  lines.push('## 9. Evidence and artifacts');
  lines.push('');
  lines.push(
    renderTable(
      ['Artifact', 'Path'],
      artifacts.map((artifact) => [artifact.label, `[${artifact.path}](${artifact.path})`])
    )
  );
  lines.push(`- Screenshots and traces are stored in \`screenshots/\` and \`traces/\` relative to this report.`);
  lines.push(`- Logs: \`logs/qa.log\`.`);
  lines.push('');

  lines.push('## 10. Agent handoff');
  lines.push('');
  const handoffBugs = bugs.bugs
    .filter((bug) => bug.severity === 'P0' || bug.severity === 'P1' || bug.triageRequired)
    .slice(0, 12);
  if (!handoffBugs.length) {
    lines.push('No P0/P1 or triage-required items. Review potential findings in `bugs.json` before starting new work.');
  } else {
    lines.push('Prioritized work items:');
    lines.push('');
    for (const bug of handoffBugs) {
      lines.push(
        `${handoffBugs.indexOf(bug) + 1}. **${bug.id} (${bug.severity}, ${bug.classification})** — ${bug.title}`
      );
      lines.push(`   - Verify with: \`${bug.agentTask.verificationCommand}\``);
      lines.push(`   - Candidate files: ${bug.agentTask.candidateFiles.map((file) => `\`${file}\``).join(', ')}`);
    }
    lines.push('');
    lines.push('Agent rules:');
    lines.push('');
    lines.push('- Read `qa/AGENT_WORKFLOW.md` and `qa/QA_RULES.md` before editing.');
    lines.push('- Reproduce first; do not weaken assertions to make a test pass.');
    lines.push('- Do not expose secrets, cookies or environment values in evidence.');
    lines.push('- Do not perform production writes, uploads/imports, auth changes or real-account actions.');
    lines.push('- Do not commit, push or deploy without explicit user approval.');
  }
  lines.push('');

  lines.push('## 11. Classification legend');
  lines.push('');
  lines.push(renderTable(['Status', 'Meaning'], coverage.statusTaxonomy.map(([status, meaning]) => [status, meaning])));

  lines.push('## 12. What remains unverified');
  lines.push('');
  for (const item of coverage.notTested) lines.push(`- **${item.area}** — ${item.reason}`);
  lines.push('');
  lines.push('_Generated by the Sisyphus-Deck autonomous QA harness. Reports are evidence, not guarantees._');
  lines.push('');

  return redactString(lines.join('\n'));
}

function writeArtifact(file, value) {
  writeText(file, safeJson(value));
}

export function publishLatest(paths) {
  rmDir(paths.latest);
  ensureDir(paths.latest);
  copyDir(paths.runDir, paths.latest);
}

export function writeReports({
  paths,
  runId,
  target,
  baseUrl,
  environment,
  gitState,
  results,
  discovery,
  bugs,
  productionProbe,
  preflight,
  startedAt,
  finishedAt
}) {
  const summary = summarizeResults(results);
  const coverage = buildCoverage({
    results,
    discovery,
    fixtures: { dataPresent: environment?.data?.counts ?? {}, available: environment?.data?.available },
    bugs,
    productionProbe
  });
  const verdict = computeVerdict({ summary, bugs, productionProbe, preflight });

  writeArtifact(paths.environment, { schemaVersion: 1, runId, environment });
  writeArtifact(paths.gitState, { schemaVersion: 1, runId, gitState });
  writeArtifact(paths.testResults, {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    runId,
    target,
    baseUrl,
    summary,
    results
  });
  writeArtifact(paths.bugs, {
    ...bugs,
    runId,
    target: { name: target, baseUrl, productionBaseUrl: environment?.target?.productionBaseUrl ?? config.productionBaseUrl }
  });
  writeArtifact(paths.coverage, {
    ...coverage,
    runId,
    target,
    baseUrl
  });
  if (discovery) {
    writeArtifact(paths.discovery, {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      runId,
      baseUrl,
      summary: discovery.summary,
      seeds: discovery.seeds,
      newRoutes: discovery.newRoutes,
      visitedPaths: discovery.visitedPaths,
      pages: discovery.pages,
      findings: discovery.findings
    });
  } else {
    writeArtifact(paths.discovery, {
      schemaVersion: 1,
      runId,
      enabled: false,
      reason: 'UI discovery not selected for this run.'
    });
  }
  if (productionProbe) {
    writeArtifact(paths.productionProbe, productionProbe);
  } else {
    writeArtifact(paths.productionProbe, {
      schemaVersion: 1,
      runId,
      enabled: false,
      reason: 'Production probe not selected or disabled for this run.'
    });
  }

  const artifacts = [
    { label: 'JSON test results', path: 'test-results.json' },
    { label: 'JSON bug list', path: 'bugs.json' },
    { label: 'JSON coverage', path: 'coverage.json' },
    { label: 'JSON discovery', path: 'discovery.json' },
    { label: 'JSON production probe', path: 'production-probe.json' },
    { label: 'Environment snapshot', path: 'environment.json' },
    { label: 'Git state', path: 'git-state.json' },
    { label: 'Markdown bug report', path: 'bugs.md' }
  ];

  const report = renderReport({
    runId,
    target,
    baseUrl,
    environment,
    gitState,
    results,
    summary,
    discovery,
    bugs,
    coverage,
    productionProbe,
    preflight,
    verdict,
    startedAt,
    finishedAt,
    artifacts
  });
  writeText(paths.report, report);

  const bugsMarkdown = [
    '# Sisyphus-Deck Bugs',
    '',
    `Run: \`${runId}\` · Generated: ${new Date().toISOString()}`,
    '',
    `Summary: ${bugs.summary.total} item(s) — ${bugs.summary.confirmed} confirmed, ${bugs.summary.potential} potential, ${bugs.summary.testFailures} test failures requiring triage.`,
    '',
    ...bugs.bugs.map(renderBugDetails),
    'See `report.md` for scope, blocked areas and unverified functionality.',
    ''
  ].join('\n');
  writeText(path.join(paths.runDir, 'bugs.md'), redactString(bugsMarkdown));

  publishLatest(paths);

  return { summary, coverage, verdict, artifacts };
}

export function computeExitCode(verdict) {
  if (verdict.code === 'BLOCKED') return 2;
  if (verdict.code === 'FAIL') return 1;
  return 0;
}

export function reportRelative(paths, file) {
  return relativeTo(paths.runDir, file);
}
