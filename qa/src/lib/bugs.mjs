import { createHash } from 'node:crypto';

const SEVERITY_RANK = { P0: 0, P1: 1, P2: 2, P3: 3, P4: 4 };
const STATUS_RANK = { confirmed: 0, 'test-failure': 1, potential: 2 };

const CATEGORY_BY_TYPE = {
  'http-5xx': 'availability',
  'broken-internal-link': 'navigation',
  'navigation-failed': 'navigation',
  'page-error': 'runtime',
  'console-error': 'runtime',
  'bad-response': 'network',
  'request-failure': 'network',
  'horizontal-overflow': 'layout',
  'offscreen-elements': 'layout',
  'broken-image': 'assets',
  'unnamed-control': 'accessibility',
  'missing-alt': 'accessibility',
  'duplicate-id': 'accessibility',
  'heading-structure': 'accessibility',
  'missing-main': 'accessibility',
  'missing-skip-link': 'accessibility',
  'obscured-control': 'layout',
  'empty-main': 'content',
  'audit-failed': 'runtime',
  'production-availability': 'availability',
  'production-performance': 'performance'
};

const CONFIDENCE_BY_TYPE = {
  'horizontal-overflow': 'medium',
  'unnamed-control': 'medium',
  'missing-alt': 'medium',
  'duplicate-id': 'medium',
  'heading-structure': 'medium',
  'missing-skip-link': 'medium',
  'obscured-control': 'low',
  'console-error': 'low',
  'request-failure': 'low',
  'offscreen-elements': 'low',
  'empty-main': 'medium'
};

function normalizeText(value, limit = 240) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit);
}

function fingerprintFor(key) {
  return createHash('sha1').update(String(key)).digest('hex').slice(0, 16);
}

function findingKey(finding) {
  const type = finding.type || 'unknown';
  const path = finding.path || '';
  const viewport = finding.viewport || '';
  const selector = finding.selector || '';
  const detail = normalizeText(finding.detail, 320);
  switch (type) {
    case 'bad-response':
    case 'request-failure':
    case 'broken-image':
    case 'missing-alt':
      return `${type}|${detail}`;
    case 'unnamed-control':
      return `${type}|${selector || path}|${viewport}`;
    case 'duplicate-id':
      return `${type}|${selector || detail}`;
    case 'missing-skip-link':
      return `${type}|${viewport}`;
    case 'horizontal-overflow':
    case 'offscreen-elements':
    case 'heading-structure':
      return `${type}|${path}|${viewport}`;
    case 'console-error':
    case 'page-error':
      return `${type}|${normalizeText(finding.detail, 200)}`;
    case 'obscured-control':
      return `${type}|${selector}|${normalizeText(finding.detail, 160)}`;
    case 'broken-internal-link':
    case 'http-5xx':
    case 'navigation-failed':
    case 'empty-main':
    case 'missing-main':
    case 'audit-failed':
      return `${type}|${path}`;
    default:
      return `${type}|${path}|${viewport}|${selector || detail}`;
  }
}

function categoryForType(type, fallback = 'functional') {
  return CATEGORY_BY_TYPE[type] ?? fallback;
}

function confidenceFor(type, confirmed) {
  if (!confirmed) return 'low';
  return CONFIDENCE_BY_TYPE[type] ?? 'high';
}

function categoryForSuite(suite) {
  if (suite === 'i18n') return 'internationalization';
  if (suite === 'api') return 'api';
  if (suite === 'admin') return 'security';
  if (suite === 'accessibility') return 'accessibility';
  if (suite === 'responsive') return 'layout';
  if (suite === 'search') return 'search';
  if (suite === 'navigation') return 'navigation';
  if (suite === 'details' || suite === 'modules') return 'functional';
  return 'functional';
}

function candidateFilesFor(type) {
  switch (type) {
    case 'horizontal-overflow':
    case 'offscreen-elements':
    case 'obscured-control':
      return ['src/routes/+layout.svelte', 'src/app.css', 'src/lib/components'];
    case 'unnamed-control':
    case 'missing-alt':
    case 'duplicate-id':
    case 'heading-structure':
    case 'missing-main':
    case 'missing-skip-link':
      return ['src/routes/+layout.svelte', 'src/lib/components', 'src/routes'];
    case 'broken-image':
      return ['src/lib/assets.ts', 'src/lib/components/EntityCard.svelte', 'static/assets'];
    case 'bad-response':
    case 'request-failure':
      return ['src/routes', 'src/hooks.server.ts', 'static'];
    case 'console-error':
    case 'page-error':
    case 'audit-failed':
      return ['src/routes', 'src/lib/components', 'src/hooks.server.ts'];
    case 'broken-internal-link':
      return ['src/lib/navigation.ts', 'src/routes', 'src/lib/components'];
    case 'production-availability':
    case 'production-performance':
      return ['.runtime/zrok-url', 'docs', '.github/workflows/qa.yml'];
    default:
      return ['src/routes', 'src/lib/components'];
  }
}

function reproductionStepsFor(finding, baseUrl) {
  const path = finding.path || '/';
  const isProduction = finding.source === 'production-probe';
  const steps = isProduction
    ? [
        `Run a read-only request to ${baseUrl}${path}.`,
        'Record the HTTP status, duration and response excerpt without authenticating or writing data.'
      ]
    : [
        `Start the local staging server at ${baseUrl}.`,
        `Open ${baseUrl}${path} in Chromium with the ${finding.viewport || 'desktop'} viewport.`
      ];
  switch (finding.type) {
    case 'horizontal-overflow':
      steps.push('Compare document.documentElement.scrollWidth with window.innerWidth.');
      break;
    case 'unnamed-control':
      steps.push(`Inspect ${finding.selector || 'the reported control'} and its accessible name in DevTools.`);
      break;
    case 'broken-image':
      steps.push(`Inspect the image source ${finding.detail} and its network response.`);
      break;
    case 'bad-response':
    case 'request-failure':
      steps.push('Open the Network panel, reproduce the page load and inspect the failed request.');
      break;
    case 'console-error':
    case 'page-error':
      steps.push('Open DevTools Console, reload and capture the full stack trace.');
      break;
    case 'missing-alt':
      steps.push(`Inspect ${finding.selector || 'the reported image'} and add an appropriate alt attribute.`);
      break;
    case 'duplicate-id':
      steps.push(`Search the DOM for duplicate id ${finding.selector || finding.detail}.`);
      break;
    case 'heading-structure':
      steps.push('Inspect the heading outline and ensure exactly one meaningful H1 is visible.');
      break;
    case 'missing-skip-link':
      steps.push('Press Tab once on page load and verify a skip link is the first focusable control.');
      break;
    case 'obscured-control':
      steps.push(`Inspect ${finding.selector || 'the reported control'} and identify ${finding.detail || 'the covering element'}.`);
      break;
    default:
      steps.push(`Observe: ${finding.detail || finding.title}.`);
  }
  steps.push('Capture a screenshot and the relevant console/network evidence.');
  return steps;
}

function makeFindingBug(finding, baseUrl) {
  const key = findingKey(finding);
  const fingerprint = fingerprintFor(key);
  const confirmed = Boolean(finding.confirmed);
  const severity = finding.severity || 'P2';
  const category = categoryForType(finding.type);
  const occurrence = {
    source: finding.source || 'ui-discovery',
    testId: finding.testId || null,
    path: finding.path || '',
    viewport: finding.viewport || '',
    locale: finding.locale || 'en',
    selector: finding.selector || null,
    detail: finding.detail || '',
    evidenceImage: finding.evidenceImage || null
  };
  const isProduction = finding.source === 'production-probe';
  return {
    fingerprint,
    key,
    source: isProduction ? 'production-probe' : 'ui-discovery',
    status: confirmed ? 'confirmed' : 'potential',
    classification: confirmed ? 'Confirmed bug' : 'Potential bug',
    severity,
    category,
    confidence: confidenceFor(finding.type, confirmed),
    title: finding.title || `UI discovery finding on ${finding.path || '/'}`,
    detail: finding.detail || '',
    expected: 'The route renders without HTTP, runtime, layout, asset or accessibility defects.',
    actual: finding.detail || finding.title || '',
    viewport: finding.viewport || '',
    baseUrl,
    occurrences: [occurrence],
    occurrencesDeduped: 1,
    evidence: {
      screenshots: occurrence.evidenceImage ? [occurrence.evidenceImage] : [],
      traces: [],
      urls: finding.path ? [`${baseUrl}${finding.path}`] : []
    },
    reproduction: {
      steps: reproductionStepsFor(finding, baseUrl),
      command: isProduction
        ? `node qa/run-qa.mjs --suite=production --target=production`
        : `node qa/run-qa.mjs --suite=discovery --base-url=${baseUrl}`
    },
    triageRequired: !confirmed,
    agentTask: {
      title: `Fix ${category} issue: ${finding.title || finding.type}`,
      goal: finding.title || `Resolve ${finding.type} on ${finding.path || '/'}`,
      candidateFiles: candidateFilesFor(finding.type),
      acceptanceCriteria: [
        'The reported symptom is no longer reproducible in the same viewport and locale.',
        'The relevant discovery route passes without new console, network or accessibility regressions.',
        'A regression run is attached to the fix.'
      ],
      verificationCommand: isProduction
        ? 'node qa/run-qa.mjs --suite=production --target=production'
        : `node qa/run-qa.mjs --suite=discovery --base-url=${baseUrl}`,
      guardrails: [
        'Do not change production data, auth configuration or hosting without explicit approval.',
        'Do not expose secrets, cookies or environment values in evidence.',
        'Do not commit, push or deploy without user approval.'
      ]
    }
  };
}

function makeTestFailureBug(result, baseUrl) {
  const message = result.error?.message || result.actual || 'Test failed without an explicit assertion message';
  const key = `functional-test-failure|${result.id}|${normalizeText(message, 160)}`;
  const severity = result.severityHint || 'P2';
  const firstScreenshot = result.evidence?.screenshots?.[0]?.path ?? null;
  const firstTrace = result.evidence?.traces?.[0]?.path ?? null;
  return {
    fingerprint: fingerprintFor(key),
    key,
    source: 'functional-suite',
    status: 'test-failure',
    classification: 'Test failure — triage required',
    severity,
    category: categoryForSuite(result.suite),
    confidence: 'low',
    title: `Test failure: ${result.id} — ${result.name}`,
    detail: message,
    expected: result.expected || 'The test expectation passes.',
    actual: result.actual || message,
    viewport: result.viewport || '',
    baseUrl,
    occurrences: [
      {
        source: 'functional-suite',
        testId: result.id,
        path: result.url ? new URL(result.url).pathname : '',
        viewport: result.viewport || '',
        locale: result.locale || '',
        selector: null,
        detail: message,
        evidenceImage: firstScreenshot
      }
    ],
    occurrencesDeduped: 1,
    evidence: {
      screenshots: result.evidence?.screenshots?.map((shot) => shot.path) ?? [],
      traces: result.evidence?.traces?.map((trace) => trace.path) ?? [],
      urls: result.url ? [result.url] : []
    },
    reproduction: {
      steps: result.stepsPlanned?.length
        ? result.stepsPlanned
        : [`Run the ${result.id} regression test with the same viewport and locale.`],
      command: `node qa/run-qa.mjs --ids=${result.id} --base-url=${baseUrl}`
    },
    triageRequired: true,
    agentTask: {
      title: `Triage failing test ${result.id}`,
      goal: 'Determine whether this is a product bug, a test defect or an environment blocker before changing application code.',
      candidateFiles: candidateFilesFor(result.suite === 'accessibility' ? 'unnamed-control' : 'console-error'),
      acceptanceCriteria: [
        'The failure is reproduced or explicitly classified as a test defect or environment blocker.',
        'A minimal fix (application or test) is covered by the same test and the broader regression suite.',
        'The triage decision is recorded in QA agent handoff notes.'
      ],
      verificationCommand: `node qa/run-qa.mjs --ids=${result.id} --base-url=${baseUrl}`,
      guardrails: [
        'Do not weaken the assertion just to make the test pass.',
        'Do not change production data or auth configuration.',
        'Do not commit, push or deploy without user approval.'
      ]
    },
    test: {
      id: result.id,
      name: result.name,
      suite: result.suite,
      viewport: result.viewport,
      locale: result.locale,
      error: result.error ?? null,
      status: result.status,
      trace: firstTrace
    }
  };
}

function mergeOccurrence(existing, incoming) {
  const duplicate = existing.occurrences.some(
    (occurrence) =>
      occurrence.path === incoming.path &&
      occurrence.viewport === incoming.viewport &&
      occurrence.selector === incoming.selector &&
      normalizeText(occurrence.detail, 160) === normalizeText(incoming.detail, 160)
  );
  if (!duplicate && existing.occurrences.length < 40) existing.occurrences.push(incoming);
  if (incoming.evidenceImage && !existing.evidence.screenshots.includes(incoming.evidenceImage)) {
    existing.evidence.screenshots.push(incoming.evidenceImage);
  }
}

function mergeFindingBugs(bugsByKey, finding, baseUrl) {
  const candidate = makeFindingBug(finding, baseUrl);
  const existing = bugsByKey.get(candidate.key);
  if (!existing) {
    bugsByKey.set(candidate.key, candidate);
    return;
  }
  mergeOccurrence(existing, candidate.occurrences[0]);
  existing.occurrencesDeduped = existing.occurrences.length;
  if (SEVERITY_RANK[candidate.severity] < SEVERITY_RANK[existing.severity]) {
    existing.severity = candidate.severity;
  }
  if (candidate.status === 'confirmed') {
    existing.status = 'confirmed';
    existing.classification = 'Confirmed bug';
    existing.triageRequired = false;
    existing.confidence = confidenceFor(finding.type, true);
  }
  if (candidate.detail && !existing.detail.includes(candidate.detail)) {
    existing.detail = `${existing.detail} | ${candidate.detail}`.slice(0, 1000);
  }
  for (const url of candidate.evidence.urls) {
    if (!existing.evidence.urls.includes(url)) existing.evidence.urls.push(url);
  }
}

function productionFinding(productionProbe, baseUrl) {
  if (!productionProbe?.probes?.length) return null;
  const notFound = productionProbe.probes.find((probe) => probe.status === 404);
  const blocked = productionProbe.probes.find((probe) => probe.status >= 500 || probe.status === 0);
  const failing = notFound ?? blocked;
  if (failing) {
    const status = failing.status;
    // A 404 is a specific missing production route and is recorded as a confirmed
    // defect. A 5xx/timeout is a production availability blocker: it is not safe
    // to attribute it to application code without separating tunnel/hosting noise.
    const confirmed = status === 404;
    const detail = [
      `Probe ${failing.path} returned ${status || 'NETWORK_ERROR'}`,
      failing.attempts ? `after ${failing.attempts} attempt(s)` : '',
      failing.durationMs !== undefined ? `in ${failing.durationMs}ms` : '',
      failing.error ? `error=${failing.error}` : '',
      failing.textExcerpt ? `body=${normalizeText(failing.textExcerpt, 180)}` : ''
    ]
      .filter(Boolean)
      .join('; ');
    return {
      type: 'production-availability',
      severity: 'P1',
      confirmed,
      title:
        status === 404
          ? 'Public production route is missing (HTTP 404)'
          : status === 0
            ? 'Public production probe is blocked by a network/DNS failure'
            : `Public production probe is blocked by HTTP ${status}`,
      detail,
      path: failing.path || '/',
      viewport: 'production',
      source: 'production-probe',
      baseUrl
    };
  }
  const slow = productionProbe.probes.find(
    (probe) => probe.status === 200 && probe.durationMs > (productionProbe.slowResponseMs ?? 4000)
  );
  if (slow) {
    return {
      type: 'production-performance',
      severity: 'P3',
      confirmed: false,
      title: `Public production response is slow (${slow.durationMs}ms)`,
      detail: `Probe ${slow.path} returned HTTP 200 in ${slow.durationMs}ms, above the configured threshold.`,
      path: slow.path,
      viewport: 'production',
      source: 'production-probe',
      baseUrl
    };
  }
  return null;
}

export function classifyBugs({ findings = [], testResults = [], productionProbe = null, baseUrl, runId }) {
  const generatedAt = new Date().toISOString();
  const bugsByKey = new Map();

  for (const finding of findings) {
    if (!finding || !finding.type || finding.baselineScreenshot) continue;
    mergeFindingBugs(bugsByKey, finding, baseUrl);
  }

  const productionIssue = productionFinding(productionProbe, productionProbe?.baseUrl ?? baseUrl);
  if (productionIssue) mergeFindingBugs(bugsByKey, productionIssue, productionProbe?.baseUrl ?? baseUrl);

  for (const result of testResults) {
    if (result.status !== 'failed') continue;
    const candidate = makeTestFailureBug(result, baseUrl);
    // Test failures are intentionally kept separate from discovery findings: they
    // require triage before anyone may call them confirmed product bugs.
    if (!bugsByKey.has(candidate.key)) bugsByKey.set(candidate.key, candidate);
  }

  const bugs = [...bugsByKey.values()].sort((a, b) => {
    const statusDelta = STATUS_RANK[a.status] - STATUS_RANK[b.status];
    if (statusDelta !== 0) return statusDelta;
    const severityDelta = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (severityDelta !== 0) return severityDelta;
    return a.fingerprint.localeCompare(b.fingerprint);
  });

  bugs.forEach((bug, index) => {
    bug.id = `BUG-${String(index + 1).padStart(4, '0')}`;
    bug.occurrencesDeduped = bug.occurrences.length;
    bug.evidence.screenshots = [...new Set(bug.evidence.screenshots.filter(Boolean))];
    bug.evidence.traces = [...new Set(bug.evidence.traces.filter(Boolean))];
    bug.evidence.urls = [...new Set(bug.evidence.urls.filter(Boolean))];
  });

  const byStatus = { confirmed: 0, potential: 0, 'test-failure': 0 };
  const bySeverity = { P0: 0, P1: 0, P2: 0, P3: 0, P4: 0 };
  const byCategory = {};
  for (const bug of bugs) {
    byStatus[bug.status] = (byStatus[bug.status] ?? 0) + 1;
    bySeverity[bug.severity] = (bySeverity[bug.severity] ?? 0) + 1;
    byCategory[bug.category] = (byCategory[bug.category] ?? 0) + 1;
  }

  return {
    schemaVersion: 1,
    generatedAt,
    runId,
    summary: {
      total: bugs.length,
      confirmed: byStatus.confirmed,
      potential: byStatus.potential,
      testFailures: byStatus['test-failure'],
      triageRequired: bugs.filter((bug) => bug.triageRequired).length,
      byStatus,
      bySeverity,
      byCategory,
      highestSeverity: bugs.find((bug) => bug.severity !== 'P4')?.severity ?? 'none'
    },
    bugs
  };
}
