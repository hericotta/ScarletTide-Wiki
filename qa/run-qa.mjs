#!/usr/bin/env node
import { config, resolveBaseUrl, withRunPaths } from './config/qa.config.mjs';
import { ensureDir, exists, timestampSlug, writeText } from './src/lib/fs-utils.mjs';
import { initLogger, createLogger, closeLogger } from './src/lib/logger.mjs';
import { collectGitState, collectEnvironment, preflight } from './src/lib/environment.mjs';
import { getFixtures } from './src/lib/fixtures.mjs';
import { openBrowser, createContext, closeContext } from './src/lib/browser.mjs';
import { Evidence } from './src/lib/evidence.mjs';
import { TestRunner } from './src/lib/runner.mjs';
import { selectTests, testCatalog, allTests, SUITES } from './src/test-registry.mjs';
import { runUiDiscovery } from './src/discovery/ui-discovery.mjs';
import { runProductionProbe } from './src/production/probe.mjs';
import { classifyBugs } from './src/lib/bugs.mjs';
import { writeReports, computeExitCode, summarizeResults } from './src/lib/report.mjs';
import { safeJson } from './src/lib/security.mjs';

const HELP = `Sisyphus-Deck autonomous QA harness

Usage:
  node qa/run-qa.mjs [options]

Options:
  --suite=<name>       all | discovery | functional | regression | production |
                       ${SUITES.join(' | ')}
                       (default: all)
  --target=<name>      local | production (default: local)
  --base-url=<url>     Override the local staging base URL
  --ids=<id,id>        Run only the listed test IDs (comma-separated)
  --tags=<tag,tag>     Run only tests carrying at least one tag
  --locale=<vi|zh|en>  Functional browser locale (default: en)
  --max-pages=<n>      Discovery crawl cap (default: ${config.crawl.maxPages})
  --timeout=<ms>       Page navigation timeout override
  --no-discovery       Skip UI discovery during an "all" run
  --no-production      Skip the public production probe during an "all" run
  --skip-preflight     Skip the local staging health preflight
  --list-tests         Print the test catalog and exit
  --help               Show this help

Safety:
  - Read-only only. No production writes, uploads, imports, real accounts or stress tests.
  - Admin tests are restricted to local staging and never use a real credential.
  - Production target is limited to the read-only availability probe in this harness.
  - No commit, push, deploy, migration or hosting change is performed.
`;

function parseList(value) {
  return String(value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseArgs(argv) {
  const options = {
    suite: 'all',
    target: 'local',
    baseUrl: '',
    ids: [],
    tags: [],
    locale: '',
    maxPages: null,
    timeout: null,
    noDiscovery: false,
    noProduction: false,
    skipPreflight: false,
    listTests: false,
    help: false
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const readValue = (name) => {
      if (arg.includes('=')) return arg.split('=').slice(1).join('=');
      const next = argv[index + 1];
      if (!next || next.startsWith('--')) throw new Error(`${name} requires a value`);
      index += 1;
      return next;
    };
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--list-tests') options.listTests = true;
    else if (arg === '--no-discovery') options.noDiscovery = true;
    else if (arg === '--no-production') options.noProduction = true;
    else if (arg === '--skip-preflight') options.skipPreflight = true;
    else if (arg.startsWith('--suite')) options.suite = readValue('--suite');
    else if (arg.startsWith('--target')) options.target = readValue('--target');
    else if (arg.startsWith('--base-url')) options.baseUrl = readValue('--base-url');
    else if (arg.startsWith('--ids')) options.ids.push(...parseList(readValue('--ids')));
    else if (arg.startsWith('--tags')) options.tags.push(...parseList(readValue('--tags')));
    else if (arg.startsWith('--locale')) options.locale = readValue('--locale');
    else if (arg.startsWith('--max-pages')) options.maxPages = Number(readValue('--max-pages'));
    else if (arg.startsWith('--timeout')) options.timeout = Number(readValue('--timeout'));
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

function blockedResultFor(test, reason, baseUrl) {
  return {
    id: test.id,
    name: test.name,
    suite: test.suite,
    tags: test.tags ?? [],
    severityHint: test.severity ?? 'P2',
    preconditions: test.preconditions ?? '',
    expected: test.expected ?? '',
    stepsPlanned: test.steps ?? [],
    status: 'blocked',
    startedAt: new Date().toISOString(),
    durationMs: 0,
    viewport: test.viewport ?? 'desktop',
    locale: config.locales.functional,
    baseUrl,
    url: '',
    actual: reason,
    steps: [],
    evidence: { screenshots: [], traces: [] },
    console: { errors: [], warnings: [], pageErrors: [] },
    network: { badResponses: [], requestFailures: [] },
    error: { name: 'QABlocked', message: reason, stack: '', retryable: false },
    attempts: 0,
    skippedReason: reason
  };
}

async function runBrowserTests({ browser, selectedTests, paths, logger, baseUrl, fixtures }) {
  const runner = new TestRunner({ paths, logger, baseUrl, fixtures });
  const groups = Object.fromEntries(Object.keys(config.browser.viewports).map((name) => [name, []]));
  for (const test of selectedTests) {
    const viewport = test.viewport && groups[test.viewport] ? test.viewport : 'desktop';
    groups[viewport].push(test);
  }

  for (const viewportName of Object.keys(groups)) {
    const group = groups[viewportName];
    if (!group.length) continue;
    const viewport = config.browser.viewports[viewportName] ?? config.browser.viewports.desktop;
    logger.info(`Running ${group.length} ${viewportName} test(s)`, { baseUrl, locale: config.locales.functional });

    for (const test of group) {
      let context = null;
      try {
        context = await createContext(browser, viewport, config.locales.functional, baseUrl);
        await runner.runTest(test, {
          context,
          viewportName,
          locale: config.locales.functional
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.error(`Runner failed to execute ${test.id}`, { error: message });
        runner.results.push(blockedResultFor(test, `Runner setup failed: ${message}`, baseUrl));
      } finally {
        if (context) await closeContext(context);
      }
      await new Promise((resolve) => setTimeout(resolve, 180));
    }
  }

  return runner.results;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(HELP);
    return 0;
  }
  if (options.listTests) {
    for (const test of testCatalog()) {
      console.log(`${test.id}\t${test.suite}\t${test.viewport}\t${test.severity}\t${test.name}`);
    }
    console.log(`\n${allTests.length} test case(s) in the catalog.`);
    return 0;
  }

  if (!['all', 'discovery', 'functional', 'regression', 'production', ...SUITES].includes(options.suite)) {
    throw new Error(`Unknown suite "${options.suite}". Use --help to see supported suites.`);
  }
  if (!['local', 'production'].includes(options.target)) {
    throw new Error(`Unknown target "${options.target}". Use local or production.`);
  }
  if (options.target === 'production' && options.suite !== 'production') {
    throw new Error(
      'Production target is restricted to --suite=production (read-only availability probe). Full functional/admin testing runs against local staging only.'
    );
  }
  if (options.locale && !config.locales.supported.includes(options.locale)) {
    throw new Error(`Unsupported locale "${options.locale}". Supported: ${config.locales.supported.join(', ')}`);
  }

  if (options.maxPages && Number.isFinite(options.maxPages)) config.crawl.maxPages = Math.max(1, Math.floor(options.maxPages));
  if (options.timeout && Number.isFinite(options.timeout)) {
    config.crawl.pageTimeoutMs = Math.max(1000, Math.floor(options.timeout));
    config.request.timeoutMs = Math.max(1000, Math.floor(options.timeout));
  }
  if (options.locale) config.locales.functional = options.locale;

  const baseUrl = resolveBaseUrl(options.target, options.baseUrl);
  const runIdBase = timestampSlug();
  let runId = runIdBase;
  let suffix = 1;
  while (exists(config.report.runs) && exists(`${config.report.runs}/${runId}`)) {
    runId = `${runIdBase}-${suffix}`;
    suffix += 1;
  }
  const paths = withRunPaths(runId);
  ensureDir(paths.runDir);
  ensureDir(paths.screenshots);
  ensureDir(paths.traces);
  ensureDir(paths.logs);
  initLogger(`${paths.logs}/qa.log`);
  const logger = createLogger('qa');

  const startedAt = new Date().toISOString();
  const fixtures = getFixtures();
  let browserHandle = null;
  const results = [];
  let discovery = null;
  let productionProbe = null;
  let preflightResult = null;
  let gitState = null;
  let environment = null;

  try {
    logger.info('QA run starting', {
      runId,
      target: options.target,
      suite: options.suite,
      baseUrl,
      discovery: options.suite === 'all' || options.suite === 'discovery',
      production: options.suite === 'all' || options.suite === 'production'
    });

    gitState = collectGitState();
    writeText(paths.gitState, safeJson({ schemaVersion: 1, runId, gitState }));

    if (options.target === 'local' && !options.skipPreflight) {
      preflightResult = await preflight(baseUrl, logger);
      if (!preflightResult.ok) {
        const reason = `Local staging preflight failed: ${preflightResult.failures
          .map((item) => `${item.url} → ${item.status || 'network error'}`)
          .join(', ')}`;
        logger.error(reason);
        results.push({
          ...blockedResultFor(
            {
              id: 'ENV-001',
              name: 'Local staging preflight',
              suite: 'environment',
              tags: ['environment', 'preflight'],
              severity: 'P1',
              preconditions: 'The local staging server is running.',
              expected: 'The root and /characters routes return HTTP 200.',
              steps: ['Probe / and /characters']
            },
            reason,
            baseUrl
          )
        });
      }
    } else if (options.target === 'local') {
      preflightResult = {
        ok: true,
        skipped: true,
        checkedAt: new Date().toISOString(),
        baseUrl,
        probes: [],
        failures: []
      };
      logger.warn('Preflight skipped by CLI flag');
    }

    const selectedTests =
      options.suite === 'all'
        ? selectTests({ suite: 'all', ids: options.ids, tags: options.tags })
        : options.suite === 'discovery' || options.suite === 'production'
          ? []
          : selectTests({ suite: options.suite, ids: options.ids, tags: options.tags });

    const targetedRun = options.ids.length > 0 || options.tags.length > 0;
    const includeDiscovery =
      (options.suite === 'discovery' || (options.suite === 'all' && !targetedRun)) && !options.noDiscovery;
    const includeProduction =
      (options.suite === 'production' || (options.suite === 'all' && !targetedRun)) && !options.noProduction;
    const preflightOk = options.target === 'production' ? true : Boolean(preflightResult?.ok);
    const browserNeeded = preflightOk && (includeDiscovery || selectedTests.length > 0);

    if (browserNeeded) {
      try {
        browserHandle = await openBrowser(logger);
        let version = '';
        try {
          version = await browserHandle.browser.version();
        } catch {
          version = '';
        }
        browserHandle.version = version;
        logger.info('Browser ready', { mode: browserHandle.mode, version });
      } catch (error) {
        const reason = `Browser could not be started: ${error instanceof Error ? error.message : String(error)}`;
        logger.error(reason);
        if (includeDiscovery) {
          results.push(
            blockedResultFor(
              {
                id: 'DISC-000',
                name: 'UI discovery',
                suite: 'discovery',
                tags: ['discovery'],
                severity: 'P1',
                preconditions: 'A Chromium browser is available.',
                expected: 'Discovery visits the capped route list.',
                steps: ['Start Chromium', 'Crawl capped routes']
              },
              reason,
              baseUrl
            )
          );
        }
        for (const test of selectedTests) results.push(blockedResultFor(test, reason, baseUrl));
        if (browserHandle) {
          try {
            await browserHandle.close();
          } catch {
            // Browser may already be gone.
          }
        }
        browserHandle = null;
      }
    }

    if (browserHandle) {
      if (includeDiscovery) {
        logger.info('Starting UI discovery', { baseUrl, maxPages: config.crawl.maxPages });
        try {
          discovery = await runUiDiscovery({
            browser: browserHandle.browser,
            logger: logger.child('discovery'),
            evidence: new Evidence(paths),
            baseUrl,
            maxPages: config.crawl.maxPages
          });
          results.push(...discovery.results);
          logger.info('UI discovery finished', {
            pages: discovery.summary.pagesVisited,
            findings: discovery.summary.findings,
            confirmed: discovery.summary.confirmedFindings
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          logger.error('UI discovery failed', { error: message });
          results.push(
            blockedResultFor(
              {
                id: 'DISC-000',
                name: 'UI discovery',
                suite: 'discovery',
                tags: ['discovery'],
                severity: 'P1',
                preconditions: 'The application and browser are available.',
                expected: 'Discovery visits the capped route list.',
                steps: ['Run capped discovery']
              },
              `Discovery failed: ${message}`,
              baseUrl
            )
          );
        }
      }

      if (selectedTests.length) {
        const browserResults = await runBrowserTests({
          browser: browserHandle.browser,
          selectedTests,
          paths,
          logger: logger.child('tests'),
          baseUrl,
          fixtures
        });
        results.push(...browserResults);
      }
    } else if (selectedTests.length && preflightOk) {
      for (const test of selectedTests) {
        results.push(blockedResultFor(test, 'Browser was not available.', baseUrl));
      }
    }

    if (includeProduction) {
      logger.info('Starting read-only production probe', { baseUrl: config.productionBaseUrl });
      try {
        productionProbe = await runProductionProbe({
          baseUrl: options.baseUrl && options.target === 'production' ? baseUrl : config.productionBaseUrl,
          logger: logger.child('production'),
          tableName: fixtures.table?.name ?? ''
        });
        results.push(...productionProbe.results);
        logger.info('Production probe finished', {
          reachable: productionProbe.summary.reachable,
          rootStatus: productionProbe.summary.rootStatus,
          blocked: productionProbe.summary.blocked
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.error('Production probe failed', { error: message });
        productionProbe = {
          schemaVersion: 1,
          generatedAt: new Date().toISOString(),
          startedAt: new Date().toISOString(),
          durationMs: 0,
          baseUrl: config.productionBaseUrl,
          summary: { reachable: false, rootStatus: 0, probes: 0, blocked: true, blockedReason: message },
          probes: [],
          results: [],
          blockedReason: `Production probe failed: ${message}`,
          note: 'No production writes were performed.'
        };
      }
    }

    environment = await collectEnvironment({
      fixtures,
      browserInfo: browserHandle
        ? { mode: browserHandle.mode, cdpUrl: browserHandle.cdpUrl, version: browserHandle.version }
        : { mode: 'production-probe-only', cdpUrl: '', version: '' }
    });
    environment.target.runBaseUrl = baseUrl;
    environment.target.runTarget = options.target;
    environment.target.suite = options.suite;
    environment.preflight = preflightResult;
    writeText(paths.environment, safeJson({ schemaVersion: 1, runId, environment }));

    const bugs = classifyBugs({
      findings: discovery?.findings ?? [],
      testResults: results,
      productionProbe,
      baseUrl,
      runId
    });

    const finishedAt = new Date().toISOString();
    const written = writeReports({
      paths,
      runId,
      target: options.target,
      baseUrl,
      environment,
      gitState,
      results,
      discovery,
      bugs,
      productionProbe,
      preflight: preflightResult,
      startedAt,
      finishedAt
    });

    const exitCode = computeExitCode(written.verdict);
    const summaryLine = summarizeResults(results);
    console.log('');
    console.log(`QA run:      ${runId}`);
    console.log(`Target:      ${options.target} · ${baseUrl}`);
    console.log(`Suite:       ${options.suite}`);
    console.log(
      `Tests:       ${summaryLine.total} total · ${summaryLine.passed} passed · ${summaryLine.failed} failed · ${summaryLine.skipped} skipped · ${summaryLine.blocked} blocked`
    );
    console.log(
      `Bugs:        ${bugs.summary.confirmed} confirmed · ${bugs.summary.potential} potential · ${bugs.summary.testFailures} test failures needing triage`
    );
    console.log(`Verdict:     ${written.verdict.label}`);
    console.log(`Reason:      ${written.verdict.reason}`);
    console.log(`Report:      ${paths.runDir}/report.md`);
    console.log(`Latest:      ${paths.latest}/report.md`);
    console.log(`Exit code:   ${exitCode}`);
    return exitCode;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : '';
    logger.error('QA run failed fatally', { error: message });
    try {
      writeText(`${paths.runDir}/fatal-error.txt`, `${message}\n\n${stack}\n`);
    } catch {
      // Best-effort.
    }
    console.error(`Fatal QA error: ${message}`);
    return 2;
  } finally {
    if (browserHandle) {
      try {
        await browserHandle.close();
      } catch {
        // Browser may already be gone.
      }
    }
    logger.info('QA run ending', { runId });
    closeLogger();
  }
}

main()
  .then((exitCode) => {
    process.exitCode = exitCode;
  })
  .catch((error) => {
    console.error(`Fatal QA error: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  });
