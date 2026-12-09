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

  // --- Keyboard / focus regression suite (post-PR#30 GAP closure) -------------
  // Focus model under test: native focus on the selectable <a> options
  // (disabled options are non-focusable <div>s); Arrow keys move between
  // selectable options only; Escape closes and returns focus to the trigger.
  const focusState = (targetPage = page) => targetPage.evaluate((sel) => {
    const el = document.activeElement;
    const triggerEl = document.querySelector(sel);
    const href = el?.getAttribute?.('href') ?? '';
    const match = href.match(/\/api\/locale\/([^?]+)/);
    return { isTrigger: el === triggerEl, code: match ? match[1] : null, tag: el?.tagName ?? 'none' };
  }, TRIGGER);
  const pressAndState = async (key, targetPage = page) => {
    await targetPage.keyboard.press(key);
    await targetPage.waitForTimeout(150);
    return focusState(targetPage);
  };

  // 1) Open with Enter, Tab into list, Escape from the FIRST option.
  await page.locator(TRIGGER).evaluate((el) => el.focus());
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  record('keyboard', 'trigger opens dropdown with keyboard (Enter)', await menuOpen(page) ? 'PASS' : 'FAIL', '');
  let st = await pressAndState('Tab');
  record('keyboard', 'Tab from trigger focuses first selectable option (en, disabled skipped)',
    st.code === 'en' ? 'PASS' : 'FAIL', JSON.stringify(st));
  st = await pressAndState('Escape');
  record('focus', 'Escape from first option closes dropdown', !(await menuOpen(page)) ? 'PASS' : 'FAIL', '');
  record('focus', 'Escape from first option returns focus to trigger', st.isTrigger ? 'PASS' : 'FAIL', JSON.stringify(st));

  // 2) Arrow traversal: clamp at head, skip disabled, clamp at tail. Locale unchanged.
  await openMenu(page);
  await optionByCode(page, 'en').then((el) => el.evaluate((node) => node.focus()));
  st = await pressAndState('ArrowUp');
  record('keyboard', 'ArrowUp at first selectable option stays (clamped)', st.code === 'en' ? 'PASS' : 'FAIL', JSON.stringify(st));
  st = await pressAndState('ArrowDown');
  record('keyboard', 'ArrowDown en -> vi (skips disabled locales)', st.code === 'vi' ? 'PASS' : 'FAIL', JSON.stringify(st));
  st = await pressAndState('ArrowDown');
  record('keyboard', 'ArrowDown vi -> zh (source option)', st.code === 'zh' ? 'PASS' : 'FAIL', JSON.stringify(st));
  st = await pressAndState('ArrowDown');
  record('keyboard', 'ArrowDown at last option stays (clamped)', st.code === 'zh' ? 'PASS' : 'FAIL', JSON.stringify(st));
  st = await pressAndState('ArrowUp');
  record('keyboard', 'ArrowUp zh -> vi', st.code === 'vi' ? 'PASS' : 'FAIL', JSON.stringify(st));

  // 3) Escape from a MIDDLE option returns focus to trigger; locale unchanged by arrows/Escape.
  st = await pressAndState('Escape');
  record('focus', 'Escape from middle option closes + returns focus to trigger',
    !(await menuOpen(page)) && st.isTrigger ? 'PASS' : 'FAIL', JSON.stringify(st));
  record('focus', 'arrow navigation and Escape do not change locale',
    (await page.getAttribute('html', 'lang')) === 'vi' ? 'PASS' : 'FAIL',
    `html lang=${await page.getAttribute('html', 'lang')}`);

  // 4) Escape from the LAST option.
  await openMenu(page);
  await optionByCode(page, 'zh').then((el) => el.evaluate((node) => node.focus()));
  st = await pressAndState('Escape');
  record('focus', 'Escape from last option closes + returns focus to trigger',
    !(await menuOpen(page)) && st.isTrigger ? 'PASS' : 'FAIL', JSON.stringify(st));

  // 5) Tab / Shift+Tab still traverse selectable options in order.
  await page.locator(TRIGGER).evaluate((el) => el.focus());
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  st = await pressAndState('Tab');
  const tab1 = st.code;
  st = await pressAndState('Tab');
  const tab2 = st.code;
  st = await pressAndState('Shift+Tab');
  record('keyboard', 'Tab traverses options and Shift+Tab moves back',
    tab1 === 'en' && tab2 === 'vi' && st.code === 'en' ? 'PASS' : 'FAIL',
    `tab1=${tab1} tab2=${tab2} shiftTabBack=${st.code}`);
  await pressAndState('Escape');

  // 6) Keyboard behaviour on a mobile viewport (390x844).
  const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mobilePage = await mobileCtx.newPage();
  mobilePage.on('pageerror', (err) => consoleErrors.push(`[mobile-keyboard] pageerror: ${err.message}`));
  await mobileCtx.addCookies([{ name: 'locale', value: 'vi', url: BASE, sameSite: 'Lax' }]);
  await mobilePage.goto(`${BASE}/characters`, { waitUntil: 'domcontentloaded' });
  await mobilePage.waitForSelector('#main-content');
  await mobilePage.locator(TRIGGER).click();
  await mobilePage.locator(LISTBOX).waitFor({ state: 'visible', timeout: 5000 });
  const mobileEn = await optionByCode(mobilePage, 'en');
  if (mobileEn) await mobileEn.evaluate((node) => node.focus());
  let mst = await pressAndState('ArrowDown', mobilePage);
  const mobileArrow = mst.code;
  mst = await pressAndState('Escape', mobilePage);
  record('keyboard', 'mobile viewport: ArrowDown skips disabled, Escape returns focus to trigger',
    mobileArrow === 'vi' && mst.isTrigger ? 'PASS' : 'FAIL', `afterArrowDown=${mobileArrow} afterEscape=${JSON.stringify(mst)}`);
  await mobileCtx.close();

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
