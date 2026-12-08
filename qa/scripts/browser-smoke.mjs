#!/usr/bin/env node
import path from 'node:path';
import { config } from '../config/qa.config.mjs';
import { openBrowser, createContext, closeContext } from '../src/lib/browser.mjs';
import { createLogger } from '../src/lib/logger.mjs';
import { ensureDir, writeJson } from '../src/lib/fs-utils.mjs';

const logger = createLogger('smoke');
const outputDir = path.join(config.report.runtime);
const screenshot = path.join(outputDir, 'browser-smoke.png');
const resultFile = path.join(outputDir, 'browser-smoke.json');

let handle = null;
let context = null;
try {
  ensureDir(outputDir);
  handle = await openBrowser(logger);
  context = await createContext(handle.browser, config.browser.viewports.desktop, config.locales.functional, config.baseUrl);
  const page = await context.newPage();
  const started = Date.now();
  const response = await page.goto(config.baseUrl, { waitUntil: 'domcontentloaded', timeout: 30_000 });
  await page.locator('#main-content h1').first().waitFor({ state: 'visible', timeout: 20_000 });
  const title = await page.title();
  const h1 = (await page.locator('#main-content h1').first().textContent())?.trim() ?? '';
  await page.screenshot({ path: screenshot, fullPage: false });
  const summary = {
    ok: Boolean(response && response.status() === 200 && h1),
    baseUrl: config.baseUrl,
    status: response?.status() ?? null,
    title,
    h1,
    browserMode: handle.mode,
    browserVersion: handle.browser.version(),
    durationMs: Date.now() - started,
    screenshot,
    generatedAt: new Date().toISOString()
  };
  writeJson(resultFile, summary);
  logger.info('Browser smoke passed', { status: summary.status, title, h1, screenshot });
  console.log(JSON.stringify(summary, null, 2));
} catch (error) {
  logger.error('Browser smoke failed', { error: error.message });
  console.error(error.stack ?? error.message);
  process.exitCode = 1;
} finally {
  if (context) await closeContext(context);
  if (handle) await handle.close();
}
