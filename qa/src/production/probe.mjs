import dns from 'node:dns/promises';
import { config } from '../../config/qa.config.mjs';
import { probe } from '../lib/http.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const SAFE_HEADERS = [
  'content-type',
  'content-length',
  'cache-control',
  'etag',
  'server',
  'date',
  'strict-transport-security',
  'x-content-type-options',
  'x-frame-options',
  'referrer-policy',
  'permissions-policy',
  'content-security-policy'
];

function safeHeaders(headers) {
  const output = {};
  for (const key of SAFE_HEADERS) {
    if (headers[key] !== undefined) output[key] = headers[key];
  }
  return output;
}

function textExcerpt(html) {
  return String(html ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500);
}

function titleOf(html) {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(String(html ?? ''));
  return match ? match[1].replace(/\s+/g, ' ').trim() : '';
}

function classifyHttp(status, bodyValid = true) {
  if (status === 0 || status >= 500) return 'infrastructure';
  if (status >= 400 || !bodyValid) return 'application';
  return 'ok';
}

async function measureDns(hostname, timeoutMs = 5000) {
  const startedMs = Date.now();
  try {
    const addresses = await Promise.race([
      dns.lookup(hostname, { all: true }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`DNS lookup timed out after ${timeoutMs}ms`)), timeoutMs)
      )
    ]);
    return {
      hostname,
      status: 'ok',
      durationMs: Date.now() - startedMs,
      addresses: addresses.map((entry) => ({ address: entry.address, family: entry.family }))
    };
  } catch (error) {
    return {
      hostname,
      status: 'failed',
      durationMs: Date.now() - startedMs,
      addresses: [],
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

async function probeWithRetry(url, options, logger, label) {
  let result = null;
  let attempts = 0;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    attempts = attempt;
    result = await probe(url, { ...options, retries: 0 });
    const transient = result.status === 0 || [502, 503, 504].includes(result.status);
    if (!transient || attempt === 2) break;
    logger?.warn('Transient production probe failure; retrying once', {
      label,
      status: result.status,
      error: result.error
    });
    await sleep(1500 * attempt);
  }
  return { result, attempts };
}

function findAssetReference(html, extension) {
  const pattern = new RegExp(`(?:src|href)="([^"]+\\.${extension}(?:\\?[^"]*)?)"`, 'gi');
  const candidates = [...String(html ?? '').matchAll(pattern)]
    .map((match) => match[1].replace(/^\.\//, '/'))
    .filter((value) => !value.startsWith('data:'));
  return candidates.find((value) => value.startsWith('/_app/')) ?? candidates[0] ?? '';
}

function result({
  id,
  name,
  status,
  baseUrl,
  url,
  actual,
  classification = 'application',
  error = null,
  skippedReason = '',
  durationMs = 0,
  evidence = { screenshots: [], traces: [] },
  console = { errors: [], warnings: [], pageErrors: [] },
  network = { badResponses: [], requestFailures: [] }
}) {
  return {
    id,
    name,
    suite: 'production',
    tags: ['production', 'read-only'],
    severityHint: status === 'failed' ? 'P1' : 'P2',
    preconditions: 'The public production URL is configured and reachable from the runner.',
    expected: 'The public production site serves the application shell read-only over HTTPS.',
    stepsPlanned: [
      'Request the public route with a bounded timeout',
      'Verify HTTP status, body shape and document title',
      'Record evidence'
    ],
    status,
    startedAt: new Date().toISOString(),
    durationMs,
    viewport: 'production',
    locale: 'default',
    baseUrl,
    url,
    actual,
    stepsRun: [{ name: 'Read-only production probe', status }],
    evidence,
    console,
    network,
    classification,
    error,
    attempts: 1,
    skippedReason
  };
}

function recordFor({ path, kind, probeResult, attempts, extra = {} }) {
  const title = kind === 'html' ? titleOf(probeResult.text) : '';
  const bodyValid =
    kind === 'html'
      ? probeResult.status === 200 && title.length > 0
      : kind === 'json'
        ? probeResult.status === 200 && Array.isArray(probeResult.json)
        : probeResult.status === 200 && probeResult.bytes > 0;
  return {
    path,
    kind,
    status: probeResult.status,
    durationMs: probeResult.durationMs,
    slow: probeResult.durationMs > config.thresholds.slowResponseMs,
    finalUrl: probeResult.finalUrl,
    title,
    contentType: probeResult.headers['content-type'] ?? '',
    bytes: probeResult.bytes,
    textExcerpt: kind === 'html' ? textExcerpt(probeResult.text) : textExcerpt(probeResult.text).slice(0, 200),
    headers: safeHeaders(probeResult.headers),
    error: probeResult.error,
    attempts,
    classification: classifyHttp(probeResult.status, bodyValid),
    ...extra
  };
}

export async function runProductionProbe({ baseUrl = config.productionBaseUrl, logger, tableName = '' } = {}) {
  const startedMs = Date.now();
  const startedAt = new Date().toISOString();
  const probes = [];
  const results = [];
  let blockedReason = '';

  let parsed = null;
  try {
    parsed = new URL(baseUrl);
  } catch {
    parsed = null;
  }

  if (!parsed || parsed.protocol !== 'https:') {
    blockedReason = `Production probe requires an HTTPS URL; received ${baseUrl || '(empty)'}.`;
    results.push(
      result({
        id: 'PROD-001',
        name: 'Public production root is reachable over HTTPS',
        status: 'blocked',
        baseUrl,
        url: baseUrl,
        actual: blockedReason,
        classification: 'configuration',
        skippedReason: blockedReason
      })
    );
    return {
      schemaVersion: 2,
      generatedAt: new Date().toISOString(),
      startedAt,
      durationMs: Date.now() - startedMs,
      baseUrl,
      summary: {
        reachable: false,
        rootStatus: 0,
        probes: 0,
        blocked: true,
        partial: false,
        dns: null,
        blockedReason
      },
      probes,
      results,
      blockedReason,
      note: 'No production writes, uploads, imports, admin login attempts or stress tests were performed.'
    };
  }

  const dnsRecord = await measureDns(parsed.hostname);
  if (dnsRecord.status !== 'ok') {
    logger?.warn('Production DNS lookup failed', { hostname: parsed.hostname, error: dnsRecord.error });
  }

  const timeoutMs = Math.max(config.request.timeoutMs, 30000);
  const rootAttempt = await probeWithRetry(
    `${baseUrl}/`,
    { timeoutMs, redirect: 'follow', maxBytes: 1_500_000 },
    logger,
    'root'
  );
  const rootProbe = rootAttempt.result;
  const rootRecord = recordFor({ path: '/', kind: 'html', probeResult: rootProbe, attempts: rootAttempt.attempts });
  rootRecord.dns = dnsRecord;
  probes.push(rootRecord);

  const rootOk = rootProbe.status === 200 && rootRecord.title.length > 0;
  if (rootOk) {
    results.push(
      result({
        id: 'PROD-001',
        name: 'Public production root is reachable over HTTPS',
        status: 'passed',
        baseUrl,
        url: `${baseUrl}/`,
        actual: `HTTP 200 in ${rootProbe.durationMs}ms after ${rootAttempt.attempts} attempt(s); title="${rootRecord.title}"; DNS ${dnsRecord.status} in ${dnsRecord.durationMs}ms.`,
        classification: 'ok',
        durationMs: rootProbe.durationMs
      })
    );
    logger?.info('Production root reachable', {
      status: rootProbe.status,
      durationMs: rootProbe.durationMs,
      title: rootRecord.title
    });
  } else {
    const rootClass = classifyHttp(rootProbe.status, rootRecord.title.length > 0);
    blockedReason =
      rootClass === 'infrastructure'
        ? rootProbe.status >= 500
          ? `Public production root returned HTTP ${rootProbe.status}; hosting/tunnel appears unavailable.`
          : `Public production root could not be reached: ${rootProbe.error || dnsRecord.error || 'network error'}.`
        : `Public production root returned HTTP ${rootProbe.status || 'network error'} without a usable application shell.`;
    results.push(
      result({
        id: 'PROD-001',
        name: 'Public production root is reachable over HTTPS',
        status: rootClass === 'infrastructure' ? 'blocked' : 'failed',
        baseUrl,
        url: `${baseUrl}/`,
        actual: `${blockedReason} (${rootAttempt.attempts} attempt(s))`,
        classification: rootClass,
        error: rootProbe.error
          ? { name: 'ProductionProbeError', message: rootProbe.error, retryable: true }
          : null,
        skippedReason: rootClass === 'infrastructure' ? blockedReason : '',
        durationMs: rootProbe.durationMs
      })
    );
    logger?.warn('Production root unavailable', { status: rootProbe.status, error: rootProbe.error });
  }

  const routeChecks = [
    { id: 'PROD-002', name: 'Public production character list is reachable', path: '/characters', kind: 'html' },
    { id: 'PROD-003', name: 'Public production item list is reachable', path: '/items', kind: 'html' },
    { id: 'PROD-004', name: 'Public production equipment list is reachable', path: '/equipment', kind: 'html' },
    { id: 'PROD-005', name: 'Public production enemy list is reachable', path: '/enemies', kind: 'html' },
    { id: 'PROD-006', name: 'Public production story list is reachable', path: '/story', kind: 'html' },
    { id: 'PROD-007', name: 'Public production database index is reachable', path: '/database', kind: 'html' },
    { id: 'PROD-008', name: 'Public production search is reachable', path: '/search?q=a', kind: 'html' },
    ...(tableName
      ? [
          {
            id: 'PROD-009',
            name: 'Public production raw-table API is reachable',
            path: `/api/raw/${encodeURIComponent(tableName)}`,
            kind: 'json'
          }
        ]
      : [])
  ];

  const assetChecks = [
    {
      id: 'PROD-010',
      name: 'Public production root serves its compiled CSS asset',
      path: findAssetReference(rootProbe.text, 'css'),
      kind: 'asset'
    },
    {
      id: 'PROD-011',
      name: 'Public production root serves its compiled JavaScript asset',
      path: findAssetReference(rootProbe.text, 'js'),
      kind: 'asset'
    }
  ];

  const allChecks = [...routeChecks, ...assetChecks];

  if (!rootOk) {
    for (const check of allChecks) {
      results.push(
        result({
          id: check.id,
          name: check.name,
          status: 'blocked',
          baseUrl,
          url: `${baseUrl}${check.path || ''}`,
          actual: `Blocked by the production root failure: ${blockedReason}`,
          classification: 'infrastructure',
          skippedReason: blockedReason
        })
      );
    }
  } else {
    for (const check of allChecks) {
      if (!check.path) {
        results.push(
          result({
            id: check.id,
            name: check.name,
            status: 'failed',
            baseUrl,
            url: `${baseUrl}/`,
            actual: 'Root HTML did not reference the expected asset, so asset delivery could not be verified.',
            classification: 'application'
          })
        );
        continue;
      }
      await sleep(650);
      const url = check.path.startsWith('http') ? check.path : `${baseUrl}${check.path.startsWith('/') ? '' : '/'}${check.path}`;
      const attempt = await probeWithRetry(
        url,
        {
          timeoutMs,
          redirect: 'follow',
          maxBytes: check.kind === 'json' ? 500_000 : check.kind === 'asset' ? 3_000_000 : 1_500_000
        },
        logger,
        check.id
      );
      const probeResult = attempt.result;
      const record = recordFor({
        path: check.path,
        kind: check.kind,
        probeResult,
        attempts: attempt.attempts,
        extra:
          check.kind === 'json'
            ? {
                jsonRowCount: Array.isArray(probeResult.json) ? probeResult.json.length : null,
                etag: probeResult.headers.etag ?? null
              }
            : {}
      });
      probes.push(record);

      const bodyValid =
        check.kind === 'html'
          ? probeResult.status === 200 && record.title.length > 0
          : check.kind === 'json'
            ? probeResult.status === 200 && Array.isArray(probeResult.json)
            : probeResult.status === 200 && probeResult.bytes > 0;
      const classification = classifyHttp(probeResult.status, bodyValid);
      const status = classification === 'ok' ? 'passed' : classification === 'infrastructure' ? 'blocked' : 'failed';
      const actual =
        classification === 'ok'
          ? check.kind === 'json'
            ? `HTTP 200 in ${probeResult.durationMs}ms; rows=${Array.isArray(probeResult.json) ? probeResult.json.length : 'unknown'}.`
            : check.kind === 'asset'
              ? `HTTP 200 in ${probeResult.durationMs}ms; ${probeResult.bytes} bytes; ${probeResult.headers['content-type'] ?? 'content-type unknown'}.`
              : `HTTP 200 in ${probeResult.durationMs}ms; title="${record.title}".`
          : classification === 'infrastructure'
            ? `HTTP ${probeResult.status || 'network error'} after ${attempt.attempts} attempt(s); production tunnel/hosting may be unstable.`
            : `HTTP ${probeResult.status || 'network error'} but the response was not a usable ${check.kind} document.`;

      results.push(
        result({
          id: check.id,
          name: check.name,
          status,
          baseUrl,
          url,
          actual,
          classification,
          error: probeResult.error
            ? { name: 'ProductionProbeError', message: probeResult.error, retryable: true }
            : null,
          skippedReason:
            classification === 'infrastructure'
              ? 'Public production probe blocked by an HTTP 5xx/network failure after retry.'
              : '',
          durationMs: probeResult.durationMs
        })
      );
    }
  }

  const blockedProbes = probes.filter((probe) => probe.classification === 'infrastructure');
  const failedProbes = probes.filter((probe) => probe.classification === 'application');
  const slowProbes = probes.filter((probe) => probe.slow);
  if (!blockedReason && blockedProbes.length) {
    blockedReason = `${blockedProbes
      .map((probe) => `${probe.path} → ${probe.status || 'network error'}`)
      .join(', ')}; production tunnel/hosting may be unstable.`;
  }
  if (!blockedReason && failedProbes.length) {
    blockedReason = `${failedProbes.map((probe) => `${probe.path} → ${probe.status}`).join(', ')}; application route/asset delivery failed.`;
  }

  const summary = {
    reachable: rootOk,
    rootStatus: rootProbe.status,
    probes: probes.length,
    blocked: !rootOk || blockedProbes.length > 0,
    partial: rootOk && blockedProbes.length > 0,
    failed: failedProbes.length > 0,
    dns: dnsRecord,
    blockedProbes: blockedProbes.map((probe) => ({ path: probe.path, status: probe.status })),
    failedProbes: failedProbes.map((probe) => ({ path: probe.path, status: probe.status })),
    slowProbes: slowProbes.map((probe) => ({ path: probe.path, durationMs: probe.durationMs })),
    blockedReason,
    slowResponseMs: config.thresholds.slowResponseMs
  };

  return {
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    startedAt,
    durationMs: Date.now() - startedMs,
    baseUrl,
    summary,
    probes,
    results,
    blockedReason,
    note: 'Read-only production evidence only. No writes, uploads, imports, admin login attempts, account creation or stress testing were performed.'
  };
}
