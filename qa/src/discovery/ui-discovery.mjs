import { config } from '../../config/qa.config.mjs';
import { createContext, closeContext } from '../lib/browser.mjs';
import { attachMonitor } from '../lib/monitor.mjs';
import { safeFilename } from '../lib/fs-utils.mjs';
import { auditPage } from './page-audit.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function slugFor(path) {
  return safeFilename(
    path
      .replace(/^\//, '')
      .replace(/[/?=&]+/g, '-')
      .replace(/-+$/g, '') || 'home',
    'route'
  );
}

function canonicalPath(value, baseUrl) {
  try {
    const url = new URL(value, baseUrl);
    const base = new URL(baseUrl);
    if (url.origin !== base.origin) return null;
    url.hash = '';
    if (url.pathname.startsWith('/api/')) return null;
    if (url.pathname === '/admin' || (url.pathname.startsWith('/admin/') && url.pathname !== '/admin/login')) return null;
    if (/\.(?:png|jpe?g|webp|gif|svg|ico|json|zip|txt|xml|pdf|css|js|woff2?|ttf)$/i.test(url.pathname)) return null;
    if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/data/')) return null;
    if (url.searchParams.has('page')) {
      const page = Number(url.searchParams.get('page'));
      if (Number.isFinite(page) && page > 1) return null;
      url.searchParams.delete('page');
    }
    return `${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

function isAllowedRoute(path) {
  const pathname = path.split('?')[0];
  const allowed = [
    '/',
    '/characters',
    '/tide-scars',
    '/skills',
    '/equipment',
    '/items',
    '/enemies',
    '/buffs',
    '/drops',
    '/recipes',
    '/story',
    '/stages',
    '/source-items',
    '/database',
    '/search',
    '/admin/login'
  ];
  return allowed.some((prefix) => (prefix === '/' ? pathname === '/' : pathname === prefix || pathname.startsWith(`${prefix}/`)));
}

export function discoverySeeds(fixtures) {
  const seeds = [
    ['home', '/'],
    ['characters-list', '/characters'],
    ['tidemarks-list', '/tide-scars'],
    ['skills-list', '/skills'],
    ['equipment-list', '/equipment'],
    ['items-list', '/items'],
    ['items-source-tab', '/items?tab=source'],
    ['enemies-list', '/enemies'],
    ['buffs-list', '/buffs'],
    ['drops-list', '/drops'],
    ['recipes-list', '/recipes'],
    ['recipes-compose-tab', '/recipes?tab=compose'],
    ['story-list', '/story'],
    ['database-index', '/database'],
    ['search-empty', '/search'],
    ['search-query', '/search?q=a'],
    ['admin-login', '/admin/login']
  ];

  const fixtureSeeds = [
    ['character-detail', fixtures.character?.path],
    ['equipment-detail', fixtures.equipment?.path],
    ['item-detail', fixtures.item?.path],
    ['enemy-detail', fixtures.enemy?.path],
    ['story-detail', fixtures.story?.path],
    ['tidemark-detail', fixtures.tidemark?.path],
    ['stage-detail', fixtures.stage?.path],
    ['source-item-detail', fixtures.sourceItem?.path],
    ['drop-detail', fixtures.drop?.path],
    ['recipe-detail', fixtures.recipe?.path],
    ['skill-detail', fixtures.skill?.path],
    ['buff-detail', fixtures.buff?.path],
    ['database-table', fixtures.table ? `/database/${encodeURIComponent(fixtures.table.name)}` : null]
  ];

  for (const [label, path] of fixtureSeeds) {
    if (path) seeds.push([label, path]);
  }

  return seeds.map(([label, path]) => ({ label, path }));
}

function finding({ page, path, viewport, type, title, severity, confirmed, detail, selector, evidence }) {
  return {
    kind: 'discovery',
    page,
    path,
    viewport,
    type,
    title,
    severity,
    confirmed,
    detail,
    selector: selector ?? null,
    evidence: evidence ?? null
  };
}

function buildFindings({ path, viewport, status, audit, monitor, responseOriginOk }) {
  const findings = [];
  if (status >= 500) {
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'http-5xx',
        title: `HTTP ${status} on ${path}`,
        severity: 'P0',
        confirmed: true,
        detail: `The document request returned HTTP ${status}.`
      })
    );
  } else if (status === 404) {
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'broken-internal-link',
        title: `Internal route returned 404: ${path}`,
        severity: 'P1',
        confirmed: true,
        detail: 'A discovered or configured route returned HTTP 404.'
      })
    );
  } else if (status === 0) {
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'navigation-failed',
        title: `Navigation failed for ${path}`,
        severity: 'P1',
        confirmed: false,
        detail: 'The document could not be loaded through the browser navigation.'
      })
    );
  }

  for (const error of monitor.pageErrors) {
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'page-error',
        title: `Uncaught page error on ${path}`,
        severity: 'P1',
        confirmed: true,
        detail: error.message,
        evidence: error.stack
      })
    );
  }

  for (const error of monitor.consoleErrors) {
    if (/Failed to load resource/i.test(error.text) && monitor.badResponses.length) continue;
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'console-error',
        title: `Console error on ${path}`,
        severity: 'P3',
        confirmed: false,
        detail: error.text,
        evidence: error.location ? JSON.stringify(error.location) : null
      })
    );
  }

  for (const response of monitor.badResponses) {
    const external = !responseOriginOk(response.url);
    const confirmed = !external && response.status >= 400;
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'bad-response',
        title: `HTTP ${response.status} resource on ${path}`,
        severity: response.status >= 500 ? 'P1' : 'P2',
        confirmed,
        detail: `${response.method} ${response.resourceType} ${response.url} returned ${response.status}.`,
        evidence: response.url
      })
    );
  }

  for (const failure of monitor.requestFailures) {
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'request-failure',
        title: `Failed network request on ${path}`,
        severity: 'P2',
        confirmed: false,
        detail: `${failure.resourceType} ${failure.url}: ${failure.failure}`,
        evidence: failure.url
      })
    );
  }

  if (audit.overflow.rootOverflow) {
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'horizontal-overflow',
        title: `Horizontal overflow on ${path} (${viewport})`,
        severity: 'P2',
        confirmed: true,
        detail: `documentWidth=${audit.overflow.documentScrollWidth}, viewportWidth=${audit.overflow.innerWidth}`,
        evidence: JSON.stringify(audit.overflow.offenders)
      })
    );
  } else if (audit.overflow.offenders.length) {
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'offscreen-elements',
        title: `Elements extend beyond the viewport on ${path}`,
        severity: 'P3',
        confirmed: false,
        detail: JSON.stringify(audit.overflow.offenders)
      })
    );
  }

  for (const image of audit.brokenImages) {
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'broken-image',
        title: `Broken image on ${path}`,
        severity: 'P2',
        confirmed: true,
        detail: image.src,
        selector: image.selector
      })
    );
  }

  for (const control of audit.unnamed) {
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'unnamed-control',
        title: `Interactive control without an accessible name on ${path}`,
        severity: 'P3',
        confirmed: true,
        detail: `${control.tag}${control.type ? `[type=${control.type}]` : ''}`,
        selector: control.selector
      })
    );
  }

  for (const image of audit.missingAlt) {
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'missing-alt',
        title: `Image missing alt attribute on ${path}`,
        severity: 'P3',
        confirmed: true,
        detail: image.src,
        selector: image.selector
      })
    );
  }

  for (const id of audit.duplicateIds) {
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'duplicate-id',
        title: `Duplicate element ID "${id}" on ${path}`,
        severity: 'P3',
        confirmed: true,
        detail: `#${id}`,
        selector: `#${id}`
      })
    );
  }

  if (audit.h1Count !== 1) {
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'heading-structure',
        title: `Expected one H1 on ${path}, found ${audit.h1Count}`,
        severity: 'P3',
        confirmed: true,
        detail: JSON.stringify(audit.h1Texts)
      })
    );
  }

  if (!audit.mainPresent) {
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'missing-main',
        title: `Main content landmark missing on ${path}`,
        severity: 'P2',
        confirmed: true,
        detail: 'No #main-content element was found.'
      })
    );
  }

  if (!audit.skipLinkPresent) {
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'missing-skip-link',
        title: `Skip-to-content link missing on ${path}`,
        severity: 'P3',
        confirmed: true,
        detail: 'No a[href="#main-content"] was found.'
      })
    );
  }

  for (const element of audit.obscured) {
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'obscured-control',
        title: `Interactive control obscured on ${path}`,
        severity: 'P3',
        confirmed: false,
        detail: `${element.selector} covered by ${element.coveredBy}`,
        selector: element.selector
      })
    );
  }

  if (audit.mainTextLength < 20) {
    findings.push(
      finding({
        page: path,
        path,
        viewport,
        type: 'empty-main',
        title: `Main content is nearly empty on ${path}`,
        severity: 'P2',
        confirmed: false,
        detail: `mainTextLength=${audit.mainTextLength}`
      })
    );
  }

  return findings;
}

async function visitPage({ context, path, viewport, logger, evidence, baseUrl }) {
  const page = await context.newPage();
  const monitor = attachMonitor(page);
  const slug = slugFor(path);
  let status = 0;
  let error = null;
  let audit = null;
  let response = null;

  try {
    response = await page.goto(`${baseUrl}${path}`, {
      waitUntil: 'domcontentloaded',
      timeout: config.crawl.pageTimeoutMs
    });
    status = response?.status() ?? 0;
    await page.waitForSelector('#main-content', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(config.crawl.settleMs);
    audit = await page.evaluate(auditPage);
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  }

  const snapshot = monitor.snapshot();
  const base = new URL(baseUrl);
  const responseOriginOk = (url) => {
    try {
      return new URL(url).origin === base.origin;
    } catch {
      return false;
    }
  };

  const findings = audit
    ? buildFindings({
        path,
        viewport,
        status,
        audit,
        monitor: snapshot,
        responseOriginOk
      })
    : [
        finding({
          page: path,
          path,
          viewport,
          type: 'audit-failed',
          title: `UI audit failed for ${path}`,
          severity: 'P1',
          confirmed: false,
          detail: error ?? 'Unknown browser error'
        })
      ];

  if (findings.length && config.crawl.screenshotAnomalies) {
    const screenshot = await evidence.screenshot(page, `DISC-${slug}`, viewport, { fullPage: false });
    if (screenshot) {
      for (const item of findings) item.evidenceImage = screenshot.path;
    }
  } else if (path === '/') {
    const screenshot = await evidence.screenshot(page, 'DISC-home', 'baseline', { fullPage: false });
    if (screenshot) findings.baselineScreenshot = screenshot.path;
  }

  monitor.detach();
  await page.close().catch(() => {});

  const confirmed = findings.filter((item) => item.confirmed);
  const statusLabel = confirmed.length ? 'failed' : 'passed';
  const result = {
    id: `DISC-${slug.replace(/^-+/, '')}`,
    name: `UI discovery: ${path} (${viewport})`,
    suite: 'discovery',
    tags: ['discovery', viewport],
    severityHint: confirmed.some((item) => item.severity === 'P0')
      ? 'P0'
      : confirmed.some((item) => item.severity === 'P1')
        ? 'P1'
        : confirmed.some((item) => item.severity === 'P2')
          ? 'P2'
          : 'P3',
    preconditions: 'The application is running and the route is reachable.',
    expected: 'Route renders without HTTP errors, runtime errors, broken assets, layout overflow or accessibility violations.',
    steps: [`Open ${path}`, 'Audit DOM, network, console, layout and accessible names', 'Capture anomaly evidence'],
    status: statusLabel,
    startedAt: new Date().toISOString(),
    durationMs: 0,
    viewport,
    locale: 'en',
    baseUrl: config.baseUrl,
    url: `${baseUrl}${path}`,
    actual:
      findings.length === 0
        ? 'Route rendered without detected anomalies.'
        : `${findings.length} anomaly finding(s): ${confirmed.length} confirmed, ${findings.length - confirmed.length} potential.`,
    stepsRun: [{ name: 'DOM/network/accessibility audit', status: 'passed' }],
    evidence: {
      screenshots: findings.filter((item) => item.evidenceImage).map((item) => ({ path: item.evidenceImage })),
      traces: []
    },
    console: {
      errors: snapshot.consoleErrors,
      warnings: snapshot.consoleWarnings,
      pageErrors: snapshot.pageErrors
    },
    network: {
      badResponses: snapshot.badResponses,
      requestFailures: snapshot.requestFailures
    },
    error: error ? { name: 'DiscoveryError', message: error } : null,
    attempts: 1,
    skippedReason: '',
    findings,
    audit: audit
      ? {
          title: audit.title,
          lang: audit.lang,
          h1Count: audit.h1Count,
          h1Texts: audit.h1Texts,
          mainTextLength: audit.mainTextLength,
          links: audit.links,
          counts: audit.counts,
          interactiveCount: audit.interactiveCount,
          overflow: audit.overflow,
          unnamedCount: audit.unnamed.length,
          missingAltCount: audit.missingAlt.length,
          brokenImageCount: audit.brokenImages.length,
          duplicateIdCount: audit.duplicateIds.length,
          obscuredCount: audit.obscured.length,
          skipLinkPresent: audit.skipLinkPresent,
          mainPresent: audit.mainPresent
        }
      : null
  };

  return { result, findings, links: audit?.links?.sample ?? [], audit };
}

export async function runUiDiscovery({ browser, logger, evidence, maxPages = config.crawl.maxPages, baseUrl = config.baseUrl }) {
  if (!baseUrl) throw new Error('runUiDiscovery requires a baseUrl');
  const fixtures = (await import('../lib/fixtures.mjs')).getFixtures();
  const seeds = discoverySeeds(fixtures);
  const seedPaths = new Set(seeds.map((seed) => seed.path));
  const results = [];
  const findings = [];
  const pages = [];
  const visited = new Set();
  const skipped = [];
  const discoveredPaths = new Set(seedPaths);
  const queue = seeds.map((seed) => ({ ...seed, depth: 0, seed: true }));
  const discoveredQueue = [];

  const desktopContext = await createContext(browser, config.browser.viewports.desktop, 'en', baseUrl);
  try {
    while ((queue.length || discoveredQueue.length) && pages.length < maxPages) {
      const item = queue.shift() ?? discoveredQueue.shift();
      const canonical = canonicalPath(item.path, baseUrl);
      if (!canonical) {
        skipped.push({ path: item.path, reason: 'disallowed-url' });
        continue;
      }
      if (visited.has(canonical)) continue;
      if (!isAllowedRoute(canonical)) {
        skipped.push({ path: item.path, reason: 'outside-allowed-prefixes' });
        continue;
      }
      visited.add(canonical);
      await sleep(config.crawl.delayMs);
      logger.info(`Discovery visiting ${canonical}`, { label: item.label, depth: item.depth });
      const started = Date.now();
      const pageResult = await visitPage({
        context: desktopContext,
        path: canonical,
        viewport: 'desktop',
        logger,
        evidence,
        baseUrl
      });
      pageResult.result.durationMs = Date.now() - started;
      pageResult.result.id = `DISC-${slugFor(canonical).replace(/^-+/, '')}`;
      results.push(pageResult.result);
      findings.push(...pageResult.findings);
      pages.push({
        path: canonical,
        label: item.label,
        depth: item.depth,
        seed: item.seed,
        status: pageResult.result.status,
        title: pageResult.audit?.title ?? '',
        lang: pageResult.audit?.lang ?? '',
        h1Count: pageResult.audit?.h1Count ?? null,
        h1Texts: pageResult.audit?.h1Texts ?? [],
        counts: pageResult.audit?.counts ?? null,
        links: pageResult.audit?.links ?? null,
        overflow: pageResult.audit?.overflow ?? null,
        findingCount: pageResult.findings.length,
        confirmedCount: pageResult.findings.filter((findingItem) => findingItem.confirmed).length,
        audit: pageResult.audit
          ? {
              interactiveCount: pageResult.audit.interactiveCount,
              unnamedCount: pageResult.audit.unnamed.length,
              missingAltCount: pageResult.audit.missingAlt.length,
              brokenImageCount: pageResult.audit.brokenImages.length,
              duplicateIdCount: pageResult.audit.duplicateIds.length,
              obscuredCount: pageResult.audit.obscured.length
            }
          : null
      });

      if (item.depth < config.crawl.maxDepth) {
        for (const link of pageResult.links) {
          const next = canonicalPath(link.href, baseUrl);
          if (!next || visited.has(next) || !isAllowedRoute(next)) continue;
          if (seedPaths.has(next)) continue;
          if (discoveredPaths.has(next)) continue;
          discoveredPaths.add(next);
          discoveredQueue.push({ label: `discovered:${link.text || next}`, path: next, depth: item.depth + 1, seed: false });
        }
      }
    }

    for (const entry of [...queue, ...discoveredQueue]) {
      skipped.push({ path: entry.path, reason: 'crawl-limit' });
    }
  } finally {
    await closeContext(desktopContext);
  }

  const mobileSeeds = [
    ['home', '/'],
    ['characters', '/characters'],
    ['items', '/items'],
    ['story', '/story'],
    ['database', '/database'],
    ['admin-login', '/admin/login']
  ];
  const mobileContext = await createContext(browser, config.browser.viewports.mobile, 'en', baseUrl);
  try {
    for (const [label, path] of mobileSeeds) {
      await sleep(config.crawl.delayMs);
      logger.info(`Mobile discovery visiting ${path}`);
      const started = Date.now();
      const pageResult = await visitPage({
        context: mobileContext,
        path,
        viewport: 'mobile',
        logger,
        evidence,
        baseUrl
      });
      pageResult.result.durationMs = Date.now() - started;
      pageResult.result.id = `DISC-MOB-${slugFor(path).replace(/^-+/, '')}`;
      results.push(pageResult.result);
      findings.push(...pageResult.findings);
      pages.push({
        path,
        label: `mobile:${label}`,
        depth: 0,
        seed: true,
        viewport: 'mobile',
        status: pageResult.result.status,
        title: pageResult.audit?.title ?? '',
        lang: pageResult.audit?.lang ?? '',
        h1Count: pageResult.audit?.h1Count ?? null,
        h1Texts: pageResult.audit?.h1Texts ?? [],
        counts: pageResult.audit?.counts ?? null,
        links: pageResult.audit?.links ?? null,
        overflow: pageResult.audit?.overflow ?? null,
        findingCount: pageResult.findings.length,
        confirmedCount: pageResult.findings.filter((findingItem) => findingItem.confirmed).length,
        audit: pageResult.audit
          ? {
              interactiveCount: pageResult.audit.interactiveCount,
              unnamedCount: pageResult.audit.unnamed.length,
              missingAltCount: pageResult.audit.missingAlt.length,
              brokenImageCount: pageResult.audit.brokenImages.length,
              duplicateIdCount: pageResult.audit.duplicateIds.length,
              obscuredCount: pageResult.audit.obscured.length
            }
          : null
      });
    }
  } finally {
    await closeContext(mobileContext);
  }

  const visitedPaths = pages.map((page) => page.path);
  const newRoutes = [...new Set(visitedPaths.filter((path) => !seedPaths.has(path)))];
  const summary = {
    seeds: seeds.length,
    pagesVisited: pages.length,
    desktopPages: pages.filter((page) => page.viewport !== 'mobile').length,
    mobilePages: pages.filter((page) => page.viewport === 'mobile').length,
    uniqueRoutes: new Set(visitedPaths).size,
    newRoutes,
    findings: findings.length,
    confirmedFindings: findings.filter((item) => item.confirmed).length,
    potentialFindings: findings.filter((item) => !item.confirmed).length,
    crawlLimitReached: pages.length >= maxPages,
    skipped: skipped.slice(0, 100)
  };

  return {
    pages,
    results,
    findings,
    summary,
    seeds,
    newRoutes,
    visitedPaths: [...new Set(visitedPaths)]
  };
}
