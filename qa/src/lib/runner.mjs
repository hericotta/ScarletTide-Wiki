import { config } from '../../config/qa.config.mjs';
import { QAAssertionError, isRetryableError } from './assert.mjs';
import { Evidence } from './evidence.mjs';
import { attachMonitor } from './monitor.mjs';

class QASkip extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'QASkip';
  }
}

class QABlock extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'QABlock';
  }
}

function withTimeout(promise, timeoutMs, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`${label} timed out after ${timeoutMs}ms`);
      error.retryable = true;
      reject(error);
    }, timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function errorToObject(error) {
  return {
    name: error?.name ?? 'Error',
    message: error?.message ?? String(error),
    stack: String(error?.stack ?? '').slice(0, 4000),
    details: error instanceof QAAssertionError ? error.details : undefined,
    retryable: Boolean(error?.retryable)
  };
}

export class TestRunner {
  constructor({ paths, logger, baseUrl, fixtures }) {
    this.paths = paths;
    this.logger = logger;
    this.baseUrl = baseUrl;
    this.fixtures = fixtures;
    this.evidence = new Evidence(paths);
    this.results = [];
  }

  async runTest(test, { context, viewportName, locale }) {
    const startedAt = new Date().toISOString();
    const startedMs = Date.now();
    const result = {
      id: test.id,
      name: test.name,
      suite: test.suite,
      tags: test.tags ?? [],
      severityHint: test.severity ?? 'P2',
      preconditions: test.preconditions ?? '',
      expected: test.expected ?? '',
      stepsPlanned: test.steps ?? [],
      status: 'failed',
      startedAt,
      durationMs: 0,
      viewport: viewportName,
      locale,
      baseUrl: this.baseUrl,
      url: '',
      actual: '',
      steps: [],
      evidence: { screenshots: [], traces: [] },
      console: { errors: [], warnings: [], pageErrors: [] },
      network: { badResponses: [], requestFailures: [] },
      error: null,
      attempts: 0,
      skippedReason: ''
    };

    if (test.skip) {
      result.status = 'skipped';
      result.skippedReason = typeof test.skip === 'string' ? test.skip : 'Skipped by test definition';
      result.durationMs = Date.now() - startedMs;
      this.results.push(result);
      this.logger.warn(`SKIP ${test.id} — ${result.skippedReason}`);
      return result;
    }

    const maxAttempts = test.retryable === false ? 1 : 2;
    let lastError = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      result.attempts = attempt;
      let page = null;
      let monitor = null;
      let traceStarted = false;

      try {
        await context.tracing.start({ screenshots: true, snapshots: true, sources: false });
        traceStarted = true;
        page = await context.newPage();
        monitor = attachMonitor(page);

        const testContext = this.createTestContext({
          test,
          page,
          context,
          monitor,
          result,
          attempt
        });

        this.logger.info(`RUN  ${test.id} (attempt ${attempt})`, {
          viewport: viewportName,
          locale
        });
        await withTimeout(Promise.resolve(test.run(testContext)), test.timeoutMs ?? 90000, test.id);

        const forcedFailures = String(process.env.QA_FORCE_FAIL ?? '')
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean);
        if (forcedFailures.includes(test.id)) {
          throw new QAAssertionError(`Controlled failure drill for ${test.id}`, { forcedFailure: true });
        }

        result.status = 'passed';
        result.url = testContext.currentUrl || page.url();
        result.actual = testContext.actual || result.actual || 'Observed the expected behavior.';
        result.steps = testContext.steps;
        const snapshot = monitor.snapshot();
        result.console = {
          errors: snapshot.consoleErrors,
          warnings: snapshot.consoleWarnings,
          pageErrors: snapshot.pageErrors
        };
        result.network = {
          badResponses: snapshot.badResponses,
          requestFailures: snapshot.requestFailures
        };
        result.evidence.screenshots.push(...testContext.screenshots);
        result.error = null;
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
        if (error instanceof QASkip || error instanceof QABlock) {
          result.status = error instanceof QASkip ? 'skipped' : 'blocked';
          result.skippedReason = error.message;
          result.url = page?.url?.() ?? '';
          result.durationMs = Date.now() - startedMs;
          result.actual = error.message;
          this.results.push(result);
          this.logger.warn(`${result.status.toUpperCase()} ${test.id} — ${error.message}`);
          return result;
        }

        if (page && monitor) {
          const snapshot = monitor.snapshot();
          result.console = {
            errors: snapshot.consoleErrors,
            warnings: snapshot.consoleWarnings,
            pageErrors: snapshot.pageErrors
          };
          result.network = {
            badResponses: snapshot.badResponses,
            requestFailures: snapshot.requestFailures
          };
          const shot = await this.evidence.screenshot(page, test.id, `failure-a${attempt}`, {
            attempt,
            fullPage: false
          });
          if (shot) result.evidence.screenshots.push(shot);
        }

        if (traceStarted) {
          const trace = await this.evidence.saveTrace(context, test.id, attempt);
          if (trace) {
            result.evidence.traces.push(trace);
            traceStarted = false;
          }
        }

        result.error = errorToObject(error);
        result.url = page?.url?.() ?? '';
        result.actual = `${error.name || 'Error'}: ${error.message}`;
        result.steps = result.steps?.length ? result.steps : [];

        if (attempt < maxAttempts && isRetryableError(error)) {
          this.logger.warn(`RETRY ${test.id} after transient error`, { error: error.message });
          continue;
        }
        break;
      } finally {
        if (traceStarted) {
          await this.evidence.discardTrace(context);
        }
        monitor?.detach();
        if (page) {
          try {
            await page.close();
          } catch {
            // Page already closed.
          }
        }
      }
    }

    result.status = lastError ? 'failed' : result.status;
    result.durationMs = Date.now() - startedMs;
    if (lastError) {
      this.logger.error(`FAIL ${test.id} — ${lastError.message}`);
    } else if (result.status === 'passed') {
      this.logger.info(`PASS ${test.id} (${result.durationMs}ms)`);
    }
    this.results.push(result);
    return result;
  }

  createTestContext({ test, page, context, monitor, result, attempt }) {
    const runner = this;
    const testContext = {
      test,
      page,
      context,
      monitor,
      attempt,
      baseUrl: this.baseUrl,
      fixtures: this.fixtures,
      config,
      logger: this.logger.child(test.id),
      evidence: this.evidence,
      steps: [],
      screenshots: [],
      actual: '',
      currentUrl: '',
      async goto(pathname, options = {}) {
        const target = new URL(pathname, `${runner.baseUrl}/`).toString();
        const response = await page.goto(target, {
          waitUntil: options.waitUntil ?? 'domcontentloaded',
          timeout: options.timeoutMs ?? config.crawl.pageTimeoutMs
        });
        testContext.currentUrl = page.url();
        if (options.waitForMain !== false) {
          await page.waitForSelector('#main-content', { timeout: options.timeoutMs ?? config.crawl.pageTimeoutMs });
        }
        if (options.settleMs ?? config.crawl.settleMs) {
          await page.waitForTimeout(options.settleMs ?? config.crawl.settleMs);
        }
        return response;
      },
      async step(name, fn) {
        const started = Date.now();
        try {
          const value = await fn();
          testContext.steps.push({ name, status: 'passed', durationMs: Date.now() - started });
          return value;
        } catch (error) {
          testContext.steps.push({
            name,
            status: 'failed',
            durationMs: Date.now() - started,
            error: error?.message ?? String(error)
          });
          throw error;
        }
      },
      note(name, detail = '') {
        testContext.steps.push({ name, status: 'passed', detail: String(detail), durationMs: 0 });
      },
      setActual(value) {
        testContext.actual = String(value);
      },
      async screenshot(label = 'evidence', fullPage = false) {
        const shot = await runner.evidence.screenshot(page, test.id, label, { attempt, fullPage });
        if (shot) testContext.screenshots.push(shot);
        return shot;
      },
      skip(reason) {
        throw new QASkip(reason);
      },
      block(reason) {
        throw new QABlock(reason);
      }
    };
    return testContext;
  }
}
