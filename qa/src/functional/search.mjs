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
  }
];
