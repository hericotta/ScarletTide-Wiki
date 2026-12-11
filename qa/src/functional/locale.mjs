import { assert, assertEqual, assertIncludes } from '../lib/assert.mjs';
import { probe } from '../lib/http.mjs';
import { mainHeading } from './helpers.mjs';

async function setLocaleCookie(context, baseUrl, locale) {
  await context.addCookies([{ name: 'locale', value: locale, url: baseUrl, sameSite: 'Lax' }]);
}

async function localeCookie(context) {
  const cookies = await context.cookies();
  return cookies.find((cookie) => cookie.name === 'locale')?.value ?? '';
}

async function openLanguageMenu(page) {
  const trigger = page.locator('header button[aria-haspopup="listbox"]');
  await trigger.click();
  const menu = page.locator('[role="listbox"]');
  await menu.waitFor({ state: 'visible' });
  return { trigger, menu };
}

async function selectedLanguage(page) {
  const { menu } = await openLanguageMenu(page);
  const selected = menu.locator('[role="option"][aria-selected="true"]');
  const count = await selected.count();
  const text = count ? await selected.first().innerText() : '';
  await page.keyboard.press('Escape');
  return { count, text };
}

export const localeTests = [
  {
    id: 'LOC-001',
    name: 'Default locale is Vietnamese when no locale cookie exists',
    suite: 'i18n',
    tags: ['regression', 'i18n'],
    severity: 'P2',
    preconditions: 'No locale cookie is set in the browser context.',
    steps: [
      'Clear browser cookies.',
      'Open / and assert html lang=vi and a Vietnamese document title.',
      'Open the language dropdown and assert exactly one language option is marked current.',
      'Restore the functional-test locale cookie.'
    ],
    expected: 'Without a cookie the app serves Vietnamese and marks Tiếng Việt as the current language option.',
    async run(ctx) {
      try {
        await ctx.context.clearCookies();
        await ctx.goto('/');
        assertEqual(await ctx.page.getAttribute('html', 'lang'), 'vi', 'Default html lang is not vi');
        const title = await ctx.page.title();
        assertIncludes(title, 'Scarlet Tide', `Unexpected default title: ${title}`);
        const current = await selectedLanguage(ctx.page);
        assertEqual(current.count, 1, 'Expected exactly one current language option');
        assertIncludes(current.text, 'Tiếng Việt', 'VI is not the current locale');
        const heading = await mainHeading(ctx.page);
        ctx.setActual(`Default locale vi served; title="${title}"; H1="${heading}".`);
      } finally {
        await setLocaleCookie(ctx.context, ctx.baseUrl, 'en');
      }
    }
  },
  {
    id: 'LOC-002',
    name: 'Locale switch to English updates html lang and persists across reload',
    suite: 'i18n',
    tags: ['regression', 'i18n'],
    severity: 'P1',
    preconditions: 'The browser context starts in Vietnamese.',
    steps: [
      'Set locale=vi and open /characters.',
      'Open the language dropdown and click the English option in the top bar.',
      'Assert html lang=en and cookie persistence after reload.'
    ],
    expected: 'Switching to English changes the document language, navigation labels and persists via cookie.',
    async run(ctx) {
      try {
        await setLocaleCookie(ctx.context, ctx.baseUrl, 'vi');
        await ctx.goto('/characters');
        assertEqual(await ctx.page.getAttribute('html', 'lang'), 'vi', 'Precondition failed: page is not vi');
        await openLanguageMenu(ctx.page);
        const english = ctx.page.locator('[role="listbox"] a[role="option"]').filter({ hasText: 'English' }).first();
        assert(await english.isVisible(), 'English locale link is not visible');
        await english.click();
        await ctx.page.waitForFunction(() => document.documentElement.lang === 'en', null, { timeout: 15000 });
        assertEqual(await localeCookie(ctx.context), 'en', 'Locale cookie was not updated to en');
        const heading = await mainHeading(ctx.page);
        assertIncludes((await ctx.page.locator('#app-sidebar').innerText()).toLowerCase(), 'characters', 'English sidebar labels not applied');
        await ctx.page.reload({ waitUntil: 'domcontentloaded' });
        await ctx.page.waitForSelector('#main-content');
        assertEqual(await ctx.page.getAttribute('html', 'lang'), 'en', 'English locale did not persist after reload');
        ctx.setActual(`Switched to English; html lang=en; cookie=en; H1="${heading}"; reload kept English.`);
      } finally {
        await setLocaleCookie(ctx.context, ctx.baseUrl, 'en');
      }
    }
  },
  {
    id: 'LOC-003',
    name: 'Locale switch to Chinese exposes zh-Hans html lang',
    suite: 'i18n',
    tags: ['regression', 'i18n'],
    severity: 'P2',
    preconditions: 'The browser context is available.',
    steps: [
      'Navigate to /api/locale/zh?redirect=/characters.',
      'Assert html lang=zh-Hans and the Chinese language option is current.',
      'Restore English.'
    ],
    expected: 'Chinese locale uses html lang=zh-Hans and applies the Chinese translation catalog.',
    async run(ctx) {
      try {
        await ctx.page.goto(`${ctx.baseUrl}/api/locale/zh?redirect=/characters`, { waitUntil: 'domcontentloaded' });
        await ctx.page.waitForSelector('#main-content');
        assertEqual(await ctx.page.getAttribute('html', 'lang'), 'zh-Hans', 'Chinese locale did not set html lang=zh-Hans');
        const current = await selectedLanguage(ctx.page);
        assertEqual(current.count, 1, 'Expected exactly one current language option');
        assertIncludes(current.text, '中文', 'Chinese language option is not marked current');
        const heading = await mainHeading(ctx.page);
        assert(heading.length > 0, 'Chinese character list H1 is empty');
        assertEqual(await localeCookie(ctx.context), 'zh', 'Locale cookie was not updated to zh');
        ctx.setActual(`Chinese locale set html lang=zh-Hans with H1="${heading}".`);
      } finally {
        await setLocaleCookie(ctx.context, ctx.baseUrl, 'en');
      }
    }
  },
  {
    id: 'LOC-004',
    name: 'Invalid locale endpoint returns HTTP 400 without setting a locale',
    suite: 'i18n',
    tags: ['regression', 'api', 'i18n'],
    severity: 'P2',
    preconditions: 'The app is reachable over HTTP.',
    steps: [
      'Request /api/locale/xx without following redirects.',
      'Assert HTTP 400 and the unsupported-locale response.'
    ],
    expected: 'Unsupported locale codes are rejected with HTTP 400.',
    async run(ctx) {
      const response = await probe(`${ctx.baseUrl}/api/locale/xx`);
      assertEqual(response.status, 400, `Expected HTTP 400 for unsupported locale, got ${response.status}`);
      assertIncludes(response.text, 'Unsupported locale', 'Unsupported locale response body is not explicit');
      ctx.setActual('Unsupported locale xx returned HTTP 400 with "Unsupported locale".');
    }
  },
  {
    id: 'LOC-005',
    name: 'Locale redirect parameter rejects protocol-relative and external targets',
    suite: 'i18n',
    tags: ['regression', 'api', 'security', 'i18n'],
    severity: 'P1',
    preconditions: 'The app is reachable over HTTP.',
    steps: [
      'Request /api/locale/en?redirect=/characters and assert a 303 to /characters.',
      'Request redirect=//evil.example and assert a 303 to /.',
      'Request redirect=https://evil.example and assert a 303 to /.'
    ],
    expected: 'Only local absolute paths are accepted as locale redirect targets; open redirects are rejected.',
    async run(ctx) {
      const safe = await probe(`${ctx.baseUrl}/api/locale/en?redirect=%2Fcharacters`);
      assertEqual(safe.status, 303, `Safe locale redirect returned ${safe.status}`);
      assertEqual(safe.headers.location, '/characters', `Safe redirect location was ${safe.headers.location}`);

      for (const target of ['//evil.example', 'https://evil.example']) {
        const response = await probe(`${ctx.baseUrl}/api/locale/en?redirect=${encodeURIComponent(target)}`);
        assertEqual(response.status, 303, `Unsafe redirect ${target} returned ${response.status}`);
        assertEqual(response.headers.location, '/', `Open redirect accepted for ${target}: ${response.headers.location}`);
      }
      ctx.setActual('Safe local redirect preserved; protocol-relative and absolute external redirects were reduced to /.');
    }
  }
];
