import { assert, assertEqual, assertIncludes, assertMatch } from '../lib/assert.mjs';
import { mainHeading } from './helpers.mjs';

async function sidebarBox(page) {
  const box = await page.locator('#app-sidebar').boundingBox();
  return box ?? { x: -1, y: 0, width: 0, height: 0 };
}

export const navigationTests = [
  {
    id: 'NAV-001',
    name: 'Home page shell renders with navigation, search, skip link and main content',
    suite: 'navigation',
    tags: ['regression', 'smoke'],
    severity: 'P1',
    preconditions: 'Local staging app is reachable and normalized data is built.',
    steps: [
      'Open / in a desktop browser context with locale=en.',
      'Assert HTTP 200, app shell, sidebar, skip link and main content.',
      'Assert document title and a non-empty H1.'
    ],
    expected: 'Home renders the full application shell, one main heading, global search and navigation.',
    async run(ctx) {
      const response = await ctx.goto('/');
      assertEqual(response?.status(), 200, `Expected HTTP 200 from /, got ${response?.status()}`);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Home H1 is empty');
      const title = await ctx.page.title();
      assertIncludes(title, 'Scarlet Tide', `Unexpected document title: ${title}`);
      assert(await ctx.page.locator('#main-content').isVisible(), 'Main content is not visible');
      const searchTrigger = ctx.page.locator('[data-global-search-trigger]');
      assert(await searchTrigger.isVisible(), 'Global search trigger is not visible');
      assertEqual(await searchTrigger.getAttribute('href'), '/search', 'Global search trigger must keep the /search no-JS fallback');
      assert(await ctx.page.locator('#app-sidebar').isVisible(), 'Desktop sidebar is not visible');
      assert(await ctx.page.locator('a[href="#main-content"]').count() === 1, 'Skip link is missing');
      assert(await ctx.page.locator('footer').isVisible(), 'Footer is not visible');
      ctx.note('Home shell rendered', `title=${title}; h1=${heading}`);
      ctx.setActual(`Home rendered with H1 "${heading}", visible sidebar/search/footer and HTTP 200.`);
    }
  },
  {
    id: 'NAV-002',
    name: 'Sidebar navigation opens character list and marks the active route',
    suite: 'navigation',
    tags: ['regression'],
    severity: 'P1',
    preconditions: 'Home page is loaded with the desktop sidebar visible.',
    steps: [
      'Click the Characters link in the sidebar.',
      'Wait for /characters and assert the page heading.',
      'Assert the matching sidebar link exposes aria-current=page.'
    ],
    expected: 'Clicking Characters navigates to /characters and marks that link as the current page.',
    async run(ctx) {
      await ctx.goto('/');
      const link = ctx.page.locator('#app-sidebar a[href="/characters"]').first();
      assert(await link.isVisible(), 'Characters sidebar link is not visible');
      await link.click();
      await ctx.page.waitForURL('**/characters', { timeout: 15000 });
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Characters page H1 is empty');
      const current = ctx.page.locator('#app-sidebar a[href="/characters"]').first();
      assertEqual(await current.getAttribute('aria-current'), 'page', 'Characters link lacks aria-current=page');
      ctx.setActual(`Navigated to ${ctx.page.url()}; H1 "${heading}"; active navigation state present.`);
    }
  },
  {
    id: 'NAV-003',
    name: 'Skip link moves keyboard focus to the main content',
    suite: 'navigation',
    tags: ['regression', 'accessibility'],
    severity: 'P3',
    preconditions: 'A page is loaded with the keyboard focus in the document.',
    steps: [
      'Press Tab once to focus the first control.',
      'Assert the skip link is focused.',
      'Press Enter and assert the URL hash and focused element target #main-content.'
    ],
    expected: 'The first Tab reaches the skip link, and activating it focuses the main content.',
    async run(ctx) {
      await ctx.goto('/');
      await ctx.page.keyboard.press('Tab');
      const focused = await ctx.page.evaluate(() => ({
        tag: document.activeElement?.tagName ?? '',
        href: document.activeElement?.getAttribute?.('href') ?? '',
        text: document.activeElement?.textContent?.trim() ?? ''
      }));
      assertEqual(focused.href, '#main-content', `First Tab focused ${focused.tag} (${focused.text}) instead of the skip link`);
      await ctx.page.keyboard.press('Enter');
      await ctx.page.waitForTimeout(250);
      const result = await ctx.page.evaluate(() => ({
        hash: window.location.hash,
        activeId: document.activeElement?.id ?? ''
      }));
      assertEqual(result.hash, '#main-content', `Skip link did not update the URL hash: ${result.hash}`);
      assertEqual(result.activeId, 'main-content', `Focus moved to "${result.activeId}" instead of main-content`);
      ctx.setActual('First Tab focused the skip link; Enter moved focus and hash to #main-content.');
    }
  },
  {
    id: 'NAV-004',
    name: 'Unknown route returns a styled 404 page',
    suite: 'navigation',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'The application is running.',
    steps: [
      'Open a unique unknown route.',
      'Assert HTTP 404 and a rendered error H1.'
    ],
    expected: 'Unknown routes return HTTP 404 and a visible, localized error page.',
    async run(ctx) {
      const response = await ctx.goto('/qa-route-that-does-not-exist-20261208');
      assertEqual(response?.status(), 404, `Expected HTTP 404, got ${response?.status()}`);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, '404 page H1 is empty');
      const text = await ctx.page.locator('#main-content').innerText();
      assertIncludes(text, '404', '404 page does not display the status code');
      ctx.setActual(`HTTP 404 rendered with H1 "${heading}".`);
    }
  },
  {
    id: 'NAV-005',
    name: 'Breadcrumb returns from a character detail page to the character list',
    suite: 'navigation',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'A character detail fixture exists.',
    steps: [
      'Open the first character detail page.',
      'Click the Characters breadcrumb link.',
      'Assert navigation to /characters.'
    ],
    expected: 'The detail breadcrumb provides a working path back to the list page.',
    async run(ctx) {
      const character = ctx.fixtures.character;
      assert(character, 'No character fixture available');
      await ctx.goto(character.path);
      const back = ctx.page.locator('main nav a[href="/characters"]').first();
      assert(await back.isVisible(), 'Characters breadcrumb link is missing');
      await back.click();
      await ctx.page.waitForURL('**/characters', { timeout: 15000 });
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Character list H1 is empty after breadcrumb navigation');
      ctx.setActual(`Breadcrumb navigated to ${ctx.page.url()}.`);
    }
  },
  {
    id: 'NAV-006',
    name: 'Desktop sidebar collapse state persists after reload',
    suite: 'navigation',
    tags: ['regression'],
    severity: 'P3',
    preconditions: 'Desktop viewport is used and localStorage is available.',
    steps: [
      'Open the home page.',
      'Click the Collapse sidebar button.',
      'Assert the sidebar width shrinks and reload preserves the collapsed state.'
    ],
    expected: 'The sidebar collapses to a narrow rail and the choice persists across reloads.',
    async run(ctx) {
      await ctx.goto('/');
      const before = await sidebarBox(ctx.page);
      assert(before.width >= 200, `Expected expanded sidebar width >= 200, got ${before.width}`);
      await ctx.page.locator('#app-sidebar button[title]').click();
      await ctx.page.waitForTimeout(450);
      const after = await sidebarBox(ctx.page);
      assert(after.width < 120, `Sidebar did not collapse: width=${after.width}`);
      assertEqual(
        await ctx.page.evaluate(() => localStorage.getItem('st-sidebar-collapsed')),
        '1',
        'Sidebar collapse preference was not stored'
      );
      await ctx.page.reload({ waitUntil: 'domcontentloaded' });
      await ctx.page.waitForSelector('#main-content');
      await ctx.page.waitForTimeout(600);
      const reloaded = await sidebarBox(ctx.page);
      assert(reloaded.width < 120, `Collapsed sidebar did not persist after reload: width=${reloaded.width}`);
      await ctx.page.evaluate(() => localStorage.removeItem('st-sidebar-collapsed'));
      ctx.setActual(`Sidebar width ${before.width}px -> ${after.width}px; persisted width ${reloaded.width}px.`);
    }
  },
  {
    id: 'NAV-007',
    name: 'Keyboard shortcut "/" opens global search, focuses its input and submits a query',
    suite: 'navigation',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'The home page is loaded and focus is not inside a form control.',
    steps: [
      'Press "/" on the document.',
      'Assert the global-search dialog opens and #global-search-input is focused.',
      'Type a known character name, press Enter and assert search results.'
    ],
    expected: 'The slash shortcut opens the shell search dialog with its input focused, and Enter submits a working GET search.',
    async run(ctx) {
      await ctx.goto('/');
      await ctx.page.keyboard.press('/');
      await ctx.page.locator('[data-global-search-dialog]').waitFor({ state: 'visible', timeout: 15000 });
      const focusedId = await ctx.page.evaluate(() => document.activeElement?.id ?? '');
      assertEqual(focusedId, 'global-search-input', `Slash shortcut focused "${focusedId}" instead of global-search-input`);
      await ctx.page.keyboard.type('Rydon');
      await ctx.page.keyboard.press('Enter');
      await ctx.page.waitForURL((url) => url.pathname === '/search' && url.searchParams.get('q') === 'Rydon', {
        timeout: 15000
      });
      const links = await ctx.page.locator('main a.panel-flat[href^="/characters/3001"]').count();
      assert(links >= 1, 'Search results did not contain the expected character detail link');
      ctx.setActual(`Slash focused search; Rydon query reached ${ctx.page.url()} with the expected character link.`);
    }
  },
  {
    id: 'NAV-008',
    name: 'Shell footer shows the localized data freshness date',
    suite: 'navigation',
    tags: ['regression', 'presentation'],
    severity: 'P2',
    preconditions: 'Meta generatedAt exists in normalized data and the desktop sidebar is visible.',
    steps: [
      'Open / in a desktop context.',
      'Read the sidebar footer freshness block.',
      'Assert it shows the localized "Data updated" label with a formatted year and no raw ISO timestamp.'
    ],
    expected: 'The shell displays when the public data was last updated, formatted for the active locale.',
    async run(ctx) {
      await ctx.goto('/');
      await ctx.page.locator('#app-sidebar').getByText(/Data updated/).waitFor({ state: 'visible', timeout: 15000 });
      const footer = await ctx.page.locator('#app-sidebar').innerText();
      assertIncludes(footer, 'Data updated', 'Sidebar footer is missing the data-updated label');
      assert(/Data updated:.*\d{4}/.test(footer), 'Sidebar freshness date has no formatted year');
      assert(!/T\d{2}:\d{2}:\d{2}/.test(footer), 'Sidebar freshness shows a raw ISO timestamp');
      ctx.setActual('Sidebar footer shows a localized, formatted data-updated date.');
    }
  }
];
