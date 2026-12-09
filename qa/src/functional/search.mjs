import { assert, assertAtLeast, assertEqual, assertIncludes } from '../lib/assert.mjs';
import { resultLinks, selectFirstNonEmpty, submitForm } from './helpers.mjs';

export const searchTests = [
  {
    id: 'SRCH-001',
    name: 'Global search returns the expected character result',
    suite: 'search',
    tags: ['regression', 'smoke'],
    severity: 'P1',
    preconditions: 'A character with source ID 3001 exists and the search index is built.',
    steps: [
      'Open /search?q=Rydon.',
      'Assert result links are present.',
      'Assert the result set contains /characters/3001.'
    ],
    expected: 'Searching for Rydon returns the character detail link for ID 3001.',
    async run(ctx) {
      await ctx.goto('/search?q=Rydon');
      const results = resultLinks(ctx.page);
      const count = await results.count();
      assertAtLeast(count, 1, 'Search for Rydon returned no results');
      const hrefs = await results.evaluateAll((links) => links.map((link) => link.getAttribute('href')));
      assert(hrefs.includes('/characters/3001'), `Expected /characters/3001 in results, got ${hrefs.slice(0, 12).join(', ')}`);
      const text = await ctx.page.locator('#main-content').innerText();
      assertIncludes(text, 'Rydon', 'Search results do not display the matched character name');
      ctx.setActual(`Rydon returned ${count} result links including /characters/3001.`);
    }
  },
  {
    id: 'SRCH-002',
    name: 'Search type filter restricts results to characters',
    suite: 'search',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'Search for Rydon returns mixed result types.',
    steps: [
      'Open /search?q=Rydon.',
      'Select the character type in the filter form and submit.',
      'Assert the URL contains type=character and all result links are character routes.'
    ],
    expected: 'Applying the character type filter returns only /characters/ links.',
    async run(ctx) {
      await ctx.goto('/search?q=Rydon');
      const form = ctx.page.locator('main form[method="GET"]').first();
      await form.locator('select[name="type"]').selectOption('character');
      await submitForm(ctx.page, form);
      const url = new URL(ctx.page.url());
      assertEqual(url.searchParams.get('type'), 'character', 'Type filter was not applied to the URL');
      const hrefs = await resultLinks(ctx.page).evaluateAll((links) => links.map((link) => link.getAttribute('href')));
      assertAtLeast(hrefs.length, 1, 'Character type filter returned no results');
      const invalid = hrefs.filter((href) => !href?.startsWith('/characters/'));
      assertEqual(invalid.length, 0, `Character filter returned non-character links: ${invalid.slice(0, 8).join(', ')}`);
      ctx.setActual(`type=character returned ${hrefs.length} character-only results.`);
    }
  },
  {
    id: 'SRCH-003',
    name: 'Search shows an empty state for a query with no matches',
    suite: 'search',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'The search index is built.',
    steps: [
      'Open /search with a unique nonsense query.',
      'Assert no result cards are rendered and an empty state message is shown.'
    ],
    expected: 'No-match searches render an explanatory empty state rather than stale or fabricated data.',
    async run(ctx) {
      await ctx.goto('/search?q=zzzz-qa-no-such-entity-20261208');
      const count = await resultLinks(ctx.page).count();
      assertEqual(count, 0, `No-match search rendered ${count} result cards`);
      const text = await ctx.page.locator('#main-content').innerText();
      assert(text.trim().length > 20, 'No-match search page has no explanatory text');
      assert(!/Rydon|Golden Laurel|Tụ Hợp/i.test(text), 'No-match page appears to contain unrelated result content');
      ctx.setActual('No-match query rendered zero results and a non-empty empty-state message.');
    }
  },
  {
    id: 'SRCH-004',
    name: 'Search pagination advances to page 2 with different results',
    suite: 'search',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'The broad query "a" produces more than 30 results.',
    steps: [
      'Open /search?q=a.',
      'Assert a next-page control and 30 result links on page 1.',
      'Click next and assert page=2 with non-empty, different results.'
    ],
    expected: 'Search pagination preserves the query and serves a distinct second page of results.',
    async run(ctx) {
      await ctx.goto('/search?q=a');
      const firstPage = resultLinks(ctx.page);
      const firstCount = await firstPage.count();
      assertAtLeast(firstCount, 20, `Expected a full first page of search results, got ${firstCount}`);
      const firstHrefs = await firstPage.evaluateAll((links) => links.map((link) => link.getAttribute('href')));
      const next = ctx.page.locator('main a[rel="next"]');
      assert(await next.isVisible(), 'Search next-page link is not visible');
      await next.click();
      await ctx.page.waitForURL((url) => url.pathname === '/search' && url.searchParams.get('page') === '2', {
        timeout: 15000
      });
      await ctx.page.waitForSelector('#main-content');
      const secondHrefs = await resultLinks(ctx.page).evaluateAll((links) => links.map((link) => link.getAttribute('href')));
      assertAtLeast(secondHrefs.length, 1, 'Search page 2 has no results');
      assert(
        secondHrefs[0] !== firstHrefs[0],
        `Search page 2 starts with the same first result as page 1: ${secondHrefs[0]}`
      );
      const url = new URL(ctx.page.url());
      assertEqual(url.searchParams.get('q'), 'a', 'Search query was lost during pagination');
      ctx.setActual(`Page 1 had ${firstCount} results; page 2 had ${secondHrefs.length} and a different first result.`);
    }
  },
  {
    id: 'SRCH-005',
    name: 'Search form submit builds a query URL and reset returns to the empty search page',
    suite: 'search',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'The search page is loaded.',
    steps: [
      'Open /search and enter Rydon in the query field.',
      'Submit the form and assert q=Rydon and results.',
      'Click Reset and assert the query and results are cleared.'
    ],
    expected: 'The visible search form submits correctly and Reset returns to /search without query state.',
    async run(ctx) {
      await ctx.goto('/search');
      const form = ctx.page.locator('main form[method="GET"]').first();
      await form.locator('input[name="q"]').fill('Rydon');
      await submitForm(ctx.page, form);
      assertEqual(new URL(ctx.page.url()).searchParams.get('q'), 'Rydon', 'Search form did not submit q=Rydon');
      assertAtLeast(await resultLinks(ctx.page).count(), 1, 'Search form submission returned no results');
      const reset = form.locator('a[href="/search"]').first();
      assert(await reset.isVisible(), 'Search reset link is not visible');
      await reset.click();
      await ctx.page.waitForURL('**/search', { timeout: 15000 });
      await ctx.page.waitForSelector('#main-content');
      assertEqual(new URL(ctx.page.url()).searchParams.get('q'), null, 'Reset did not clear q');
      assertEqual(await resultLinks(ctx.page).count(), 0, 'Reset left result cards visible');
      ctx.setActual('Form submitted q=Rydon with results; Reset returned to a query-free empty search page.');
    }
  },
  {
    id: 'GS-001',
    name: 'Global search opens by trigger and Ctrl+K, closes by Escape and backdrop, and restores focus',
    suite: 'search',
    tags: ['regression', 'smoke', 'shell', 'a11y'],
    severity: 'P1',
    preconditions: 'The application shell is loaded with JavaScript enabled.',
    steps: [
      'Open / and click the global-search trigger.',
      'Assert the dialog and input are visible and the input is focused.',
      'Press Escape and assert the dialog closes and focus returns to the trigger.',
      'Reopen with Ctrl+K and close by clicking the backdrop.'
    ],
    expected: 'Global search is keyboard- and pointer-openable, Escape/backdrop close it, and focus is restored.',
    async run(ctx) {
      await ctx.goto('/');
      const trigger = ctx.page.locator('[data-global-search-trigger]');
      const dialog = ctx.page.locator('[data-global-search-dialog]');
      const input = ctx.page.locator('#global-search-input');
      assert(await trigger.isVisible(), 'Global search trigger is not visible');

      await trigger.click();
      await dialog.waitFor({ state: 'visible', timeout: 15000 });
      assert(await input.isVisible(), 'Global search input is not visible');
      assert(await input.evaluate((element) => element === document.activeElement), 'Search input did not receive focus');

      await ctx.page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden', timeout: 15000 });
      await ctx.page.waitForTimeout(100);
      assert(
        await trigger.evaluate((element) => element === document.activeElement),
        'Focus was not restored to the trigger after Escape'
      );

      await ctx.page.keyboard.press('Control+k');
      await dialog.waitFor({ state: 'visible', timeout: 15000 });
      await ctx.page.mouse.click(4, 4);
      await dialog.waitFor({ state: 'hidden', timeout: 15000 });
      ctx.setActual('Search opened by click and Ctrl+K; Escape and backdrop closed it; focus returned to the trigger.');
    }
  },
  {
    id: 'GS-002',
    name: 'Global search returns real grouped results and keyboard selection navigates',
    suite: 'search',
    tags: ['regression', 'shell'],
    severity: 'P1',
    preconditions: 'The search index contains Rydon and JavaScript is enabled.',
    steps: [
      'Open global search and type Rydon.',
      'Assert a character group and /characters/3001 result are present.',
      'Press ArrowDown to focus the first result, then Enter, and assert navigation to its href.'
    ],
    expected: 'Results come from the existing search index and keyboard selection opens the correct route.',
    async run(ctx) {
      await ctx.goto('/');
      await ctx.page.locator('[data-global-search-trigger]').click();
      const dialog = ctx.page.locator('[data-global-search-dialog]');
      const input = ctx.page.locator('#global-search-input');
      await dialog.waitFor({ state: 'visible', timeout: 15000 });
      await input.fill('Rydon');
      await ctx.page.locator('a[data-search-result]').first().waitFor({ state: 'visible', timeout: 15000 });

      assertAtLeast(
        await ctx.page.locator('a[data-search-result][href="/characters/3001"]').count(),
        1,
        'Rydon global search did not include /characters/3001'
      );
      const text = await dialog.innerText();
      assertIncludes(text, 'Character', 'Global search did not render the character group');
      const shot = await ctx.screenshot('global-search-desktop');
      ctx.note('Screenshot', shot?.path ?? 'unavailable');

      await ctx.page.keyboard.press('ArrowDown');
      const focusedHref = await ctx.page.evaluate(() => document.activeElement?.getAttribute('href'));
      assert(focusedHref, 'ArrowDown did not focus a result link');
      await ctx.page.keyboard.press('Enter');
      await ctx.page.waitForURL((url) => url.pathname === focusedHref, { timeout: 15000 });
      ctx.setActual(`Rydon returned grouped results; keyboard selection navigated to ${focusedHref}.`);
    }
  },
  {
    id: 'GS-003',
    name: 'Global search empty state and clear-query control work',
    suite: 'search',
    tags: ['regression', 'shell'],
    severity: 'P2',
    preconditions: 'The app shell and search index are available.',
    steps: [
      'Open global search and enter a unique nonsense query.',
      'Assert the no-results state appears.',
      'Click Clear query and assert the input and results are cleared.'
    ],
    expected: 'A no-match query renders an explicit empty state and Clear query resets the dialog.',
    async run(ctx) {
      await ctx.goto('/');
      await ctx.page.locator('[data-global-search-trigger]').click();
      const dialog = ctx.page.locator('[data-global-search-dialog]');
      const input = ctx.page.locator('#global-search-input');
      await dialog.waitFor({ state: 'visible', timeout: 15000 });
      await input.fill('zzzz-qa-global-no-such-entity-20261209');
      await dialog.getByText('No results found.', { exact: true }).waitFor({ state: 'visible', timeout: 15000 });
      assertEqual(await ctx.page.locator('a[data-search-result]').count(), 0, 'No-match query rendered results');
      await dialog.getByRole('button', { name: 'Clear query' }).click();
      assertEqual(await input.inputValue(), '', 'Clear query did not empty the input');
      assertEqual(await ctx.page.locator('a[data-search-result]').count(), 0, 'Clear query left result links visible');
      ctx.setActual('No-match query showed the empty state; Clear query emptied the input and results.');
    }
  },
  {
    id: 'GS-004',
    name: 'Global search error state exposes retry and recovers',
    suite: 'search',
    tags: ['regression', 'shell'],
    severity: 'P2',
    preconditions: 'The app shell is loaded and the search API can be intercepted.',
    steps: [
      'Intercept /api/search and return HTTP 503.',
      'Open global search, query Rydon, and assert the error state and Retry.',
      'Remove the interception, click Retry and assert results return.'
    ],
    expected: 'Search failures are explicit and retryable without breaking the shell.',
    async run(ctx) {
      await ctx.goto('/');
      await ctx.page.route('**/api/search**', (route) =>
        route.fulfill({ status: 503, contentType: 'application/json', body: '{}' })
      );
      await ctx.page.locator('[data-global-search-trigger]').click();
      const dialog = ctx.page.locator('[data-global-search-dialog]');
      const input = ctx.page.locator('#global-search-input');
      await dialog.waitFor({ state: 'visible', timeout: 15000 });
      await input.fill('Rydon');
      await dialog
        .getByRole('paragraph')
        .filter({ hasText: 'Search is unavailable. Try again.' })
        .waitFor({ state: 'visible', timeout: 15000 });
      const retry = dialog.getByRole('button', { name: 'Retry' });
      assert(await retry.isVisible(), 'Retry button is not visible in the error state');
      await ctx.page.unroute('**/api/search**');
      await retry.click();
      await ctx.page.locator('a[data-search-result]').first().waitFor({ state: 'visible', timeout: 15000 });
      ctx.setActual('Injected search 503 showed the error state; Retry recovered real grouped results.');
    }
  },
  {
    id: 'GS-005',
    name: 'Global search localizes its placeholder and result type labels',
    suite: 'search',
    tags: ['regression', 'shell', 'i18n'],
    severity: 'P2',
    preconditions: 'Vietnamese is selectable through the locale endpoint.',
    steps: [
      'Switch to Vietnamese via /api/locale/vi.',
      'Open global search and assert the Vietnamese placeholder.',
      'Query Rydon and assert the Vietnamese character type label.'
    ],
    expected: 'The shell search uses the active locale for its interface and type labels.',
    async run(ctx) {
      await ctx.goto('/api/locale/vi?redirect=/');
      await ctx.page.locator('[data-global-search-trigger]').click();
      const dialog = ctx.page.locator('[data-global-search-dialog]');
      const input = ctx.page.locator('#global-search-input');
      await dialog.waitFor({ state: 'visible', timeout: 15000 });
      assertIncludes(await input.getAttribute('placeholder'), 'Tìm', 'Global search placeholder is not Vietnamese');
      await input.fill('Rydon');
      await ctx.page.locator('a[data-search-result]').first().waitFor({ state: 'visible', timeout: 15000 });
      assertIncludes(await dialog.innerText(), 'Nhân vật', 'Global search type label is not Vietnamese');
      ctx.setActual('Vietnamese locale changed both the search placeholder and the character type label.');
    }
  },
  {
    id: 'GS-006',
    name: 'Global search fits a 360px viewport without horizontal overflow',
    suite: 'search',
    viewport: 'mobile-360',
    tags: ['regression', 'shell', 'responsive', 'a11y'],
    severity: 'P2',
    preconditions: 'The app shell is loaded at 360×800.',
    steps: [
      'Open the shell and global search.',
      'Assert the dialog fits the viewport and the input is visible.',
      'Assert document width does not exceed the viewport.'
    ],
    expected: 'The search dialog is usable at 360×800 with no horizontal page overflow.',
    async run(ctx) {
      await ctx.goto('/characters');
      const trigger = ctx.page.locator('[data-global-search-trigger]');
      assert(await trigger.isVisible(), 'Global search trigger is not visible at 360px');
      await trigger.click();
      const dialog = ctx.page.locator('[data-global-search-dialog]');
      await dialog.waitFor({ state: 'visible', timeout: 15000 });
      const box = await dialog.boundingBox();
      assert(box, 'Global search dialog has no bounding box');
      assert(box.width <= 360, `Search dialog is ${box.width}px wide at a 360px viewport`);
      assert(await ctx.page.locator('#global-search-input').isVisible(), 'Search input is not visible at 360px');
      const widths = await ctx.page.evaluate(() => ({ inner: window.innerWidth, scroll: document.documentElement.scrollWidth }));
      assert(widths.scroll <= widths.inner + 1, `Horizontal overflow at 360px: ${widths.scroll} > ${widths.inner}`);
      const shot = await ctx.screenshot('global-search-mobile-360');
      ctx.note('Screenshot', shot?.path ?? 'unavailable');
      ctx.setActual(`Search dialog is ${Math.round(box.width)}px wide at 360px with no horizontal overflow.`);
    }
  }
];
