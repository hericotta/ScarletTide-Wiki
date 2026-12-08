import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { config } from '../../config/qa.config.mjs';
import { ensureDir } from './fs-utils.mjs';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function cdpReachable(cdpUrl) {
  if (!cdpUrl) return false;
  try {
    const response = await fetch(`${cdpUrl.replace(/\/+$/, '')}/json/version`, {
      signal: AbortSignal.timeout(2000)
    });
    return response.ok;
  } catch {
    return false;
  }
}

function findHeadlessShell() {
  const candidates = [
    config.chromiumPath,
    path.join(process.env.PREFIX ?? '', 'bin', 'headless_shell'),
    '/data/data/com.termux/files/usr/bin/headless_shell'
  ].filter(Boolean);
  return candidates.find((candidate) => {
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}

async function startHeadlessShell(logger) {
  const binary = findHeadlessShell();
  if (!binary) return null;

  const cdp = new URL(config.cdpUrl || 'http://127.0.0.1:9222');
  const port = cdp.port || '9222';
  const profile = path.join(config.report.runtime, `chromium-profile-${process.pid}`);
  ensureDir(profile);
  const logFile = path.join(config.report.latest, 'logs', 'chromium.log');
  ensureDir(path.dirname(logFile));
  const fd = fs.openSync(logFile, 'a');

  const args = [
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--disable-crash-reporter',
    '--remote-debugging-address=127.0.0.1',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    'about:blank'
  ];

  logger?.info('Starting Termux headless_shell for CDP', { binary, port, profile });
  const child = spawn(binary, args, {
    detached: false,
    stdio: ['ignore', fd, fd]
  });
  child.on('error', (error) => logger?.error('headless_shell failed to start', { error: error.message }));

  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (await cdpReachable(config.cdpUrl)) {
      return { child, profile, logFile };
    }
    if (child.exitCode !== null) break;
    await sleep(500);
  }

  try {
    child.kill('SIGKILL');
  } catch {
    // Already stopped.
  }
  logger?.error('headless_shell did not expose CDP in time', { logFile });
  return null;
}

export async function openBrowser(logger) {
  let launched = null;
  let mode = 'launch';

  if (config.cdpUrl && (await cdpReachable(config.cdpUrl))) {
    logger?.info('Connecting to existing Chromium over CDP', { cdpUrl: config.cdpUrl });
    const browser = await chromium.connectOverCDP(config.cdpUrl);
    return {
      browser,
      mode: 'cdp-existing',
      cdpUrl: config.cdpUrl,
      close: async () => {
        try {
          await browser.close();
        } catch {
          // Disconnect only.
        }
      }
    };
  }

  if (process.platform === 'android' || findHeadlessShell()) {
    const started = await startHeadlessShell(logger);
    if (started) {
      logger?.info('Connecting to QA-managed headless_shell over CDP', { cdpUrl: config.cdpUrl });
      const browser = await chromium.connectOverCDP(config.cdpUrl);
      launched = started;
      mode = 'cdp-managed';
      return {
        browser,
        mode,
        cdpUrl: config.cdpUrl,
        close: async () => {
          try {
            await browser.close();
          } catch {
            // Ignore disconnect errors.
          }
          try {
            launched.child.kill('SIGTERM');
          } catch {
            // Already stopped.
          }
        }
      };
    }
  }

  logger?.info('Launching Playwright-managed Chromium', {
    executablePath: config.chromiumPath || '(playwright default)'
  });
  const browser = await chromium.launch({
    headless: config.browser.headless,
    executablePath: config.chromiumPath || undefined,
    slowMo: config.browser.slowMo,
    args: ['--no-sandbox', '--disable-dev-shm-usage']
  });
  return {
    browser,
    mode: 'launch',
    cdpUrl: '',
    close: async () => {
      await browser.close();
    }
  };
}

export async function createContext(browser, viewport, locale, baseUrl) {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: 1,
    isMobile: Boolean(viewport.isMobile),
    hasTouch: Boolean(viewport.hasTouch),
    locale: locale === 'zh' ? 'zh-CN' : locale,
    colorScheme: 'dark',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    ignoreHTTPSErrors: false
  });
  context.setDefaultTimeout(config.crawl.pageTimeoutMs);
  context.setDefaultNavigationTimeout(config.crawl.pageTimeoutMs);
  try {
    await context.addCookies([
      {
        name: 'locale',
        value: locale,
        url: baseUrl,
        sameSite: 'Lax'
      }
    ]);
  } catch {
    // Cookie is best-effort; the app defaults to vi when absent.
  }
  return context;
}

export async function closeContext(context) {
  try {
    await context.close();
  } catch {
    // Browser may already be gone.
  }
}
