#!/usr/bin/env node
/**
 * Browser QA for the LanguageSelector dropdown (final localization acceptance).
 *
 * Drives a real Chromium via Playwright against an already-running server
 * (local production by default). It never starts a server of its own.
 *
 * Usage:
 *   node qa/scripts/language-selector-qa.mjs [--base-url=http://127.0.0.1:3001] [--out=qa/reports/latest/language-selector]
 *
 * Writes screenshots + results.json into the output directory and prints a
 * summary. Exit code is non-zero only when a core interaction check fails;
 * known accessibility gaps (e.g. no arrow-key handling) are reported under
 * "gaps" instead of being silently marked PASS.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? 'true'];
  })
);
const BASE = (args['base-url'] || process.env.QA_BASE_URL || 'http://127.0.0.1:3001').replace(/\/$/, '');
const OUT = path.resolve(args.out || process.env.QA_OUT || 'qa/reports/latest/language-selector');
fs.mkdirSync(OUT, { recursive: true });

const VIEWPORTS = [
  { name: '360x800', width: 360, height: 800 },
  { name: '390x844', width: 390, height: 844 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1366x768', width: 1366, height: 768 },
  { name: '1440x900', width: 1440, height: 900 }
];

const results = [];
function record(area, check, status, evidence = '') {
  results.push({ area, check, status, evidence: String(evidence).slice(0, 600) });
  console.log(`${status === 'PASS' ? 'PASS' : status === 'FAIL' ? 'FAIL' : status === 'GAP' ? 'GAP ' : 'NT  '} [${area}] ${check}${evidence ? ` — ${String(evidence).slice(0, 160)}` : ''}`);
}

const TRIGGER = 'header button[aria-haspopup="listbox"]';
const LISTBOX = '[role="listbox"]';
const OPTIONS = `${LISTBOX} [role="option"]`;

async function openMenu(page) {
  await page.locator(TRIGGER).click();
  await page.locator(LISTBOX).waitFor({ state: 'visible', timeout: 5000 });
}

async function menuOpen(page) {
  return (await page.locator(TRIGGER).getAttribute('aria-expanded')) === 'true'
    && (await page.locator(LISTBOX).count()) > 0;
}

async function optionByCode(page, code) {
  // Selectable options are links to /api/locale/<code>?redirect=... — match
  // the href, not visible text (native names contain other codes as substrings).
  const byHref = page.locator(`${OPTIONS}[href="/api/locale/${code}?redirect=${encodeURIComponent('/characters/3001?tab=skills')}"]`);
  if ((await byHref.count()) > 0) return byHref.first();
  const fallback = page.locator(`${OPTIONS}[href^="/api/locale/${code}?"]`);
  return (await fallback.count()) > 0 ? fallback.first() : null;
}

async function waitForLang(page, lang, timeout = 10000) {
  try {
    await page.waitForFunction((expected) => document.documentElement.lang === expected, lang, { timeout });
    return true;
  } catch {
    return false;
  }
}

async function launchBrowser() {
  const candidates = [
    process.env.QA_CHROMIUM_PATH,
    process.env.PREFIX ? path.join(process.env.PREFIX, 'bin', 'headless_shell') : '',
    '/data/data/com.termux/files/usr/bin/headless_shell'
  ].filter(Boolean);
  for (const executablePath of candidates) {
    if (!fs.existsSync(executablePath)) continue;
    try {
      return await chromium.launch({ executablePath, args: ['--no-sandbox'] });
    } catch { /* fall through to the Playwright-bundled browser */ }
  }
  return chromium.launch({ args: ['--no-sandbox'] });
}

const consoleErrors = [];
const browser = await launchBrowser();

try {
  // ---- Core interactions on a desktop viewport ---------------------------------
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await context.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(`console: ${msg.text()}`); });
  page.on('pageerror', (err) => consoleErrors.push(`pageerror: ${err.message}`));
  page.on('requestfailed', (req) => consoleErrors.push(`requestfailed: ${req.url()} ${req.failure()?.errorText ?? ''}`));

  await context.addCookies([{ name: 'locale', value: 'vi', url: BASE, sameSite: 'Lax' }]);
  await page.goto(`${BASE}/characters/3001?tab=skills`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#main-content');

  const h1Vi = (await page.locator('h1').first().innerText()).trim();
  record('setup', 'page loads with initial locale vi', await page.getAttribute('html', 'lang') === 'vi' ? 'PASS' : 'FAIL',
    `html lang=${await page.getAttribute('html', 'lang')} h1="${h1Vi}"`);

  // Accessibility attributes on the trigger (closed state).
  const trigger = page.locator(TRIGGER);
  const ariaLabel = await trigger.getAttribute('aria-label');
  record('a11y', 'trigger has aria-haspopup=listbox + aria-expanded=false + label when closed',
    (await trigger.getAttribute('aria-haspopup')) === 'listbox'
    && (await trigger.getAttribute('aria-expanded')) === 'false' && !!ariaLabel ? 'PASS' : 'FAIL',
    `aria-label="${ariaLabel}"`);

  // Open.
  await openMenu(page);
  record('open', 'dropdown opens on trigger click', await menuOpen(page) ? 'PASS' : 'FAIL',
    `aria-expanded=${await trigger.getAttribute('aria-expanded')}`);

  // Options: native names, codes, current highlight, disabled states.
  const optionData = await page.locator(OPTIONS).evaluateAll((els) => els.map((el) => ({
    tag: el.tagName,
    text: el.innerText.replace(/\s+/g, ' ').trim(),
    selected: el.getAttribute('aria-selected'),
    disabled: el.getAttribute('aria-disabled')
  })));
  const selected = optionData.filter((o) => o.selected === 'true');
  record('options', 'exactly one option is aria-selected=true (current locale)', selected.length === 1 ? 'PASS' : 'FAIL',
    selected.map((o) => o.text).join(' | '));
  record('options', 'current highlight matches page locale (vi)', /tiếng việt/i.test(selected[0]?.text ?? '') ? 'PASS' : 'FAIL', selected[0]?.text ?? 'none');
  const hasNative = (name, code) => optionData.some((o) => o.text.includes(name) && o.text.toLowerCase().includes(code.toLowerCase()));
  record('options', 'English option shows native name + code', hasNative('English', 'en') ? 'PASS' : 'FAIL', optionData.map((o) => o.text).join(' ;; '));
  record('options', 'Vietnamese option shows native name + code', hasNative('Tiếng Việt', 'vi') ? 'PASS' : 'FAIL', '');
  record('options', 'source option shows native name + code', optionData.some((o) => o.text.includes('中文')) ? 'PASS' : 'FAIL', '');
  const disabled = optionData.filter((o) => o.disabled === 'true');
  record('options', 'not-ready languages render disabled (aria-disabled, non-link)', disabled.length > 0 && disabled.every((o) => o.tag !== 'A') ? 'PASS' : 'FAIL',
    `${disabled.length} disabled option(s), e.g. ${disabled[0]?.text ?? 'none'}`);
  record('options', 'listbox has role + accessible name', (await page.locator(LISTBOX).getAttribute('role')) === 'listbox'
    && !!(await page.locator(LISTBOX).getAttribute('aria-label')) ? 'PASS' : 'FAIL',
    `aria-label="${await page.locator(LISTBOX).getAttribute('aria-label')}"`);

  // Scrollability of the long configured list (11 targets + source at audit time).
  const scrollInfo = await page.locator(LISTBOX).evaluate((el) => {
    const cs = getComputedStyle(el);
    return { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, overflowY: cs.overflowY, maxHeight: cs.maxHeight };
  });
  let scrolled = false;
  if (scrollInfo.scrollHeight > scrollInfo.clientHeight) {
    await page.locator(LISTBOX).evaluate((el) => { el.scrollTop = el.clientHeight; });
    const after = await page.locator(LISTBOX).evaluate((el) => el.scrollTop);
    scrolled = after > 0;
  }
  record('scroll', 'long list is height-capped and scrollable',
    scrollInfo.overflowY === 'auto' && (scrolled || scrollInfo.scrollHeight <= scrollInfo.clientHeight) ? 'PASS' : 'FAIL',
    JSON.stringify({ ...scrollInfo, scrolled }));
  if (scrollInfo.scrollHeight <= scrollInfo.clientHeight) {
    record('scroll', 'actual scroll travel', 'NOT TESTED', 'list fits within max-height at this viewport');
  }

  // Close by outside click.
  const openAgain = !(await menuOpen(page));
  if (openAgain) await openMenu(page);
  await page.mouse.click(20, 700);
  await page.waitForTimeout(300);
  record('close', 'dropdown closes on outside click', !(await menuOpen(page)) ? 'PASS' : 'FAIL', '');

  // Close by Escape (+ focus behaviour afterwards).
  await openMenu(page);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const closedByEscape = !(await menuOpen(page));
  const focusAfterEscape = await page.evaluate(() => {
    const el = document.activeElement;
    return el ? `${el.tagName} aria-haspopup=${el.getAttribute?.('aria-haspopup')} text=${(el.innerText || el.getAttribute?.('aria-label') || '').slice(0, 40)}` : 'none';
  });
  record('close', 'dropdown closes on Escape', closedByEscape ? 'PASS' : 'FAIL', `focus after Escape: ${focusAfterEscape}`);
  record('focus', 'focus returns to trigger on Escape', /aria-haspopup=listbox/.test(focusAfterEscape) ? 'PASS' : 'GAP',
    `activeElement after Escape: ${focusAfterEscape}`);

  // Keyboard: focus trigger, open with Enter, Tab into options, arrow keys.
  await page.locator(TRIGGER).evaluate((el) => el.focus());
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const openedByKeyboard = await menuOpen(page);
  record('keyboard', 'trigger opens dropdown with keyboard (Enter)', openedByKeyboard ? 'PASS' : 'FAIL', '');
  if (openedByKeyboard) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(200);
    const focusedAfterTab = await page.evaluate(() => document.activeElement?.getAttribute?.('role') ?? document.activeElement?.tagName);
    record('keyboard', 'Tab moves focus into the option list', focusedAfterTab === 'option' || focusedAfterTab === 'A' ? 'PASS' : 'FAIL', `activeElement=${focusedAfterTab}`);
    const before = await page.evaluate(() => document.activeElement?.innerText?.slice(0, 40) ?? '');
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(200);
    const afterArrow = await page.evaluate(() => document.activeElement?.innerText?.slice(0, 40) ?? '');
    record('keyboard', 'ArrowDown moves focus between options', before !== afterArrow ? 'PASS' : 'GAP',
      `before="${before}" after ArrowDown="${afterArrow}" (component has no arrow-key handler)`);
    await page.keyboard.press('Escape');
  }

  // Select English: route + query preserved, cookie + html lang switch.
  await openMenu(page);
  const enOption = await optionByCode(page, 'en');
  record('select', 'English option present', enOption ? 'PASS' : 'FAIL', '');
  if (enOption) {
    await enOption.click();
    const enOk = await waitForLang(page, 'en');
    record('select', 'html lang switches to en after selecting EN', enOk ? 'PASS' : 'FAIL',
      `lang=${await page.getAttribute('html', 'lang')} url=${page.url()}`);
    await page.waitForSelector('#main-content');
    const url = new URL(page.url());
    record('select', 'selecting EN preserves route and query',
      url.pathname === '/characters/3001' && url.searchParams.get('tab') === 'skills' ? 'PASS' : 'FAIL', page.url());
    const cookies = await context.cookies();
    record('select', 'selecting EN sets locale cookie to en', cookies.find((c) => c.name === 'locale')?.value === 'en' ? 'PASS' : 'FAIL',
      `cookie=${cookies.find((c) => c.name === 'locale')?.value}`);
    const h1En = (await page.locator('h1').first().innerText()).trim();
    record('select', 'EN content renders (character name)', h1En === 'Ridon' ? 'PASS' : 'FAIL', `h1="${h1En}"`);
    await openMenu(page);
    const selEn = await page.locator(`${OPTIONS}[aria-selected="true"]`).evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
    record('highlight', 'highlight follows selection to EN', selEn.length === 1 && /english/i.test(selEn[0]) ? 'PASS' : 'FAIL', selEn.join(' | '));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }

  // Select Vietnamese back.
  await openMenu(page);
  const viOption = await optionByCode(page, 'vi');
  if (viOption) {
    await viOption.click();
    const viOk = await waitForLang(page, 'vi');
    record('select', 'html lang switches back to vi after selecting VI', viOk ? 'PASS' : 'FAIL',
      `lang=${await page.getAttribute('html', 'lang')} url=${page.url()}`);
    await page.waitForSelector('#main-content');
    const h1Vi2 = (await page.locator('h1').first().innerText()).trim();
    record('select', 'selecting VI restores Vietnamese content + route',
      new URL(page.url()).pathname === '/characters/3001' && h1Vi2 === 'Rydon' ? 'PASS' : 'FAIL',
      `url=${page.url()} h1="${h1Vi2}"`);
  } else {
    record('select', 'Vietnamese option present', 'FAIL', '');
  }

  // Fallback behaviour. Probe via the API request context so the intentional
  // HTTP 400 does not pollute the page console-error check below.
  const deStatus = await context.request.get(`${BASE}/api/locale/de?redirect=/characters/3001`, { maxRedirects: 0 })
    .then((res) => res.status())
    .catch((err) => `error: ${err.message}`);
  record('fallback', 'locale endpoint rejects non-selectable locale (de)', deStatus === 400 ? 'PASS' : 'FAIL', `HTTP ${deStatus}`);
  const fallbackCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await fallbackCtx.addCookies([{ name: 'locale', value: 'de', url: BASE, sameSite: 'Lax' }]);
  const fbPage = await fallbackCtx.newPage();
  await fbPage.goto(`${BASE}/characters/3001`, { waitUntil: 'domcontentloaded' });
  await fbPage.waitForSelector('#main-content');
  const fbLang = await fbPage.getAttribute('html', 'lang');
  record('fallback', 'unavailable locale cookie falls back to a rendered default locale', fbLang && fbLang !== 'de' ? 'PASS' : 'FAIL', `html lang=${fbLang}`);
  await fallbackCtx.close();

  await context.close();

  // ---- Viewport sweep: open state must fit, screenshots as evidence -----------
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const p = await ctx.newPage();
    p.on('pageerror', (err) => consoleErrors.push(`[${vp.name}] pageerror: ${err.message}`));
    await ctx.addCookies([{ name: 'locale', value: 'en', url: BASE, sameSite: 'Lax' }]);
    await p.goto(`${BASE}/characters/3001`, { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('#main-content');
    await p.locator(TRIGGER).scrollIntoViewIfNeeded();
    await openMenu(p);
    const box = await p.locator(LISTBOX).boundingBox();
    const triggerBox = await p.locator(TRIGGER).boundingBox();
    const fits = box && triggerBox
      && box.x >= 0 && box.x + box.width <= vp.width + 1
      && box.y >= 0 && box.y + box.height <= vp.height + 1;
    record('viewport', `${vp.name}: open menu inside viewport`, fits ? 'PASS' : 'FAIL',
      box ? `menu x=${Math.round(box.x)} w=${Math.round(box.width)} right=${Math.round(box.x + box.width)} y=${Math.round(box.y)} h=${Math.round(box.height)}` : 'no box');
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    record('viewport', `${vp.name}: no horizontal page overflow with menu open`, overflow <= 1 ? 'PASS' : 'FAIL', `overflowPx=${overflow}`);
    await p.screenshot({ path: path.join(OUT, `language-selector-${vp.name}.png`) });
    await ctx.close();
  }

  record('console', 'no console/page/request errors during interactions', consoleErrors.length === 0 ? 'PASS' : 'FAIL',
    consoleErrors.slice(0, 10).join(' ;; ') || 'clean');
} finally {
  await browser.close();
}

const summary = {
  baseUrl: BASE,
  generatedAt: new Date().toISOString(),
  total: results.length,
  pass: results.filter((r) => r.status === 'PASS').length,
  fail: results.filter((r) => r.status === 'FAIL').length,
  gaps: results.filter((r) => r.status === 'GAP').length,
  notTested: results.filter((r) => r.status === 'NOT TESTED').length,
  consoleErrors,
  results
};
fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(summary, null, 2));
console.log(`\n=== ${summary.pass} PASS, ${summary.fail} FAIL, ${summary.gaps} GAP, ${summary.notTested} NOT TESTED (${summary.total} checks)`);
console.log(`Evidence written to ${OUT}`);
process.exit(summary.fail > 0 ? 1 : 0);
