import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const qaRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(qaRoot, '..');

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  }
}

function firstPublicUrl() {
  const candidates = [
    process.env.QA_PRODUCTION_URL,
    readText(path.join(repoRoot, '.runtime', 'zrok-url')),
    readText(path.join(repoRoot, '.runtime', 'public-url'))
  ].filter(Boolean);
  for (const candidate of candidates) {
    try {
      const url = new URL(candidate);
      if (url.protocol === 'https:') return url.toString().replace(/\/+$/, '');
    } catch {
      // Ignore malformed local runtime state.
    }
  }
  return 'https://sisyphus.share.zrok.io';
}

const envNumber = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

export const config = {
  repoRoot,
  qaRoot,
  baseUrl: (process.env.QA_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, ''),
  productionBaseUrl: firstPublicUrl(),
  cdpUrl: process.env.QA_CDP_URL === '0' ? '' : process.env.QA_CDP_URL || 'http://127.0.0.1:9222',
  chromiumPath: process.env.QA_CHROMIUM_PATH || '',
  browser: {
    headless: process.env.QA_HEADED !== '1',
    slowMo: envNumber('QA_SLOW_MO', 0),
    viewports: {
      desktop: { name: 'desktop', width: 1440, height: 900 },
      'desktop-1366': { name: 'desktop-1366', width: 1366, height: 768 },
      tablet: { name: 'tablet', width: 768, height: 1024 },
      mobile: { name: 'mobile', width: 390, height: 844, isMobile: true, hasTouch: true },
      'mobile-360': { name: 'mobile-360', width: 360, height: 800, isMobile: true, hasTouch: true }
    }
  },
  locales: {
    default: 'vi',
    functional: process.env.QA_LOCALE || 'en',
    supported: ['vi', 'zh', 'en']
  },
  crawl: {
    maxPages: envNumber('QA_MAX_PAGES', 34),
    maxDepth: envNumber('QA_MAX_DEPTH', 2),
    delayMs: envNumber('QA_CRAWL_DELAY_MS', 300),
    pageTimeoutMs: envNumber('QA_PAGE_TIMEOUT_MS', 35000),
    settleMs: envNumber('QA_SETTLE_MS', 500),
    screenshotAnomalies: process.env.QA_DISCOVERY_SCREENSHOTS !== '0'
  },
  request: {
    timeoutMs: envNumber('QA_HTTP_TIMEOUT_MS', 20000),
    retries: envNumber('QA_HTTP_RETRIES', 1),
    rateLimitMs: envNumber('QA_HTTP_DELAY_MS', 350),
    userAgent: 'SisyphusDeck-QA/1.0 (read-only evidence collection)'
  },
  production: {
    enabled: process.env.QA_SKIP_PRODUCTION !== '1'
  },
  report: {
    root: path.join(qaRoot, 'reports'),
    latest: path.join(qaRoot, 'reports', 'latest'),
    runs: path.join(qaRoot, 'reports', 'runs'),
    runtime: path.join(qaRoot, '.runtime')
  },
  thresholds: {
    slowResponseMs: envNumber('QA_SLOW_RESPONSE_MS', 4000),
    maxConsoleErrorsBeforeP2: 1,
    maxBrokenImagesBeforeP2: 1
  }
};

export function resolveBaseUrl(target, cliBaseUrl) {
  if (cliBaseUrl) return cliBaseUrl.replace(/\/+$/, '');
  if (target === 'production') return config.productionBaseUrl;
  return config.baseUrl;
}

export function withRunPaths(runId) {
  const runDir = path.join(config.report.runs, runId);
  const latest = config.report.latest;
  return {
    runId,
    runDir,
    latest,
    screenshots: path.join(runDir, 'screenshots'),
    traces: path.join(runDir, 'traces'),
    logs: path.join(runDir, 'logs'),
    environment: path.join(runDir, 'environment.json'),
    gitState: path.join(runDir, 'git-state.json'),
    discovery: path.join(runDir, 'discovery.json'),
    testResults: path.join(runDir, 'test-results.json'),
    bugs: path.join(runDir, 'bugs.json'),
    coverage: path.join(runDir, 'coverage.json'),
    productionProbe: path.join(runDir, 'production-probe.json'),
    report: path.join(runDir, 'report.md')
  };
}
