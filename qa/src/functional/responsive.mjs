import { assert, assertEqual, assertIncludes } from '../lib/assert.mjs';
import { assertNoRootOverflow, brokenVisibleImages, mainHeading, exerciseSplashToggle } from './helpers.mjs';

function keyPaths(fixtures) {
  return [
    { path: '/', label: 'home' },
    { path: '/characters', label: 'characters' },
    { path: '/items', label: 'items' },
    { path: '/story', label: 'story' },
    { path: '/database', label: 'database' },
    ...(fixtures.character ? [{ path: fixtures.character.path, label: 'character detail' }] : []),
    ...(fixtures.tidemark ? [{ path: fixtures.tidemark.path, label: 'tidemark detail' }] : [])
  ];
}

export const responsiveTests = [
  {
    id: 'MOB-001',
    name: 'Mobile drawer opens, locks scroll, closes with Escape and closes after navigation',
    suite: 'responsive',
    tags: ['regression', 'mobile'],
    severity: 'P1',
    viewport: 'mobile',
    preconditions: 'The mobile viewport is active (390x844) and the home page is loaded.',
    steps: [
      'Assert the sidebar is hidden and the menu button is visible.',
      'Open the drawer and assert aria-expanded, visibility and body scroll lock.',
      'Press Escape and assert the drawer closes.',
      'Open again, click Characters, assert navigation and that the drawer closes.'
    ],
    expected: 'The mobile navigation drawer is keyboard-safe and closes on Escape and after navigating.',
    async run(ctx) {
      await ctx.goto('/');
      const menu = ctx.page.locator('button[aria-controls="app-sidebar"]');
      assert(await menu.isVisible(), 'Mobile menu button is not visible');
      assertEqual(await menu.getAttribute('aria-expanded'), 'false', 'Drawer starts expanded');
      assert(!(await ctx.page.locator('#app-sidebar').isVisible()), 'Sidebar is visible before opening the drawer');

      await menu.click();
      await ctx.page.waitForTimeout(400);
      assertEqual(await menu.getAttribute('aria-expanded'), 'true', 'Drawer did not report aria-expanded=true');
      assert(await ctx.page.locator('#app-sidebar').isVisible(), 'Sidebar did not become visible');
      assertEqual(
        await ctx.page.evaluate(() => document.body.style.overflow),
        'hidden',
        'Body scroll was not locked while the drawer is open'
      );

      await ctx.page.keyboard.press('Escape');
      await ctx.page.waitForTimeout(400);
      assertEqual(await menu.getAttribute('aria-expanded'), 'false', 'Escape did not close the drawer');
      assert(
        (await ctx.page.evaluate(() => document.body.style.overflow)) !== 'hidden',
        'Body scroll remained locked after Escape'
      );

      await menu.click();
      await ctx.page.waitForTimeout(350);
      const link = ctx.page.locator('#app-sidebar a[href="/characters"]').first();
      await link.click();
      await ctx.page.waitForURL('**/characters', { timeout: 15000 });
      await ctx.page.waitForTimeout(450);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Character list H1 is empty after mobile navigation');
      assertEqual(await menu.getAttribute('aria-expanded'), 'false', 'Drawer remained open after navigation');
      ctx.setActual('Drawer opened, locked scroll, closed on Escape and closed after navigating to /characters.');
    }
  },
  {
    id: 'RSP-001',
    name: 'Key mobile pages do not cause root horizontal overflow',
    suite: 'responsive',
    tags: ['regression', 'mobile'],
    severity: 'P2',
    viewport: 'mobile',
    preconditions: 'The mobile viewport is active (390x844).',
    steps: [
      'Open each key route at 390px width.',
      'Compare document scrollWidth with viewport width.',
      'Fail with the offending route and widths if overflow is present.'
    ],
    expected: 'At 390px, the page root does not scroll horizontally; wide tables scroll inside their own wrappers.',
    async run(ctx) {
      const failures = [];
      const snapshots = [];
      for (const entry of keyPaths(ctx.fixtures)) {
        await ctx.goto(entry.path);
        const snapshot = await assertNoRootOverflow(ctx.page, entry.label).catch((error) => {
          failures.push({ path: entry.path, label: entry.label, error: error.message });
          return null;
        });
        if (snapshot) snapshots.push({ path: entry.path, ...snapshot });
      }
      assert(failures.length === 0, `Mobile root overflow detected on ${failures.length} page(s): ${JSON.stringify(failures)}`, {
        failures
      });
      ctx.note('Mobile overflow checked', `${snapshots.length} routes`);
      ctx.setActual(`No root horizontal overflow on ${snapshots.length} mobile routes at 390px.`);
    }
  },
  {
    id: 'RSP-002',
    name: 'Key desktop pages do not cause root horizontal overflow',
    suite: 'responsive',
    tags: ['regression'],
    severity: 'P2',
    viewport: 'desktop',
    preconditions: 'The desktop viewport is active (1440x900).',
    steps: [
      'Open each key route at 1440px width.',
      'Compare document scrollWidth with viewport width.',
      'Fail with the offending route and widths if overflow is present.'
    ],
    expected: 'At 1440px, the page root does not scroll horizontally.',
    async run(ctx) {
      const failures = [];
      const snapshots = [];
      for (const entry of keyPaths(ctx.fixtures)) {
        await ctx.goto(entry.path);
        const snapshot = await assertNoRootOverflow(ctx.page, entry.label).catch((error) => {
          failures.push({ path: entry.path, label: entry.label, error: error.message });
          return null;
        });
        if (snapshot) snapshots.push({ path: entry.path, ...snapshot });
      }
      assert(failures.length === 0, `Desktop root overflow detected on ${failures.length} page(s): ${JSON.stringify(failures)}`, {
        failures
      });
      ctx.setActual(`No root horizontal overflow on ${snapshots.length} desktop routes at 1440px.`);
    }
  },
  {
    id: 'RSP-003',
    name: 'Visible images on key pages load successfully',
    suite: 'responsive',
    tags: ['regression', 'assets'],
    severity: 'P2',
    viewport: 'desktop',
    preconditions: 'The desktop viewport is active and local assets are available.',
    steps: [
      'Open each key route and allow lazy assets to settle.',
      'Inspect visible images for complete=true and naturalWidth>0.',
      'Report broken source URLs.'
    ],
    expected: 'Every visible image on the key pages decodes successfully.',
    async run(ctx) {
      const failures = [];
      let checked = 0;
      for (const entry of keyPaths(ctx.fixtures)) {
        await ctx.goto(entry.path);
        await ctx.page.waitForTimeout(700);
        const broken = await brokenVisibleImages(ctx.page);
        checked += 1;
        if (broken.length > 0) failures.push({ path: entry.path, label: entry.label, broken });
      }
      assert(failures.length === 0, `Broken visible images on ${failures.length} page(s)`, { failures });
      ctx.setActual(`Visible images loaded on ${checked} key routes.`);
    }
  },
  {
    id: 'RSP-004',
    name: 'Mobile page titles and main headings remain present on core routes',
    suite: 'responsive',
    tags: ['regression', 'mobile'],
    severity: 'P2',
    viewport: 'mobile',
    preconditions: 'The mobile viewport is active.',
    steps: [
      'Open home, character list, item list, story and database routes.',
      'Assert each page has a document title and a non-empty main H1.'
    ],
    expected: 'Core mobile routes retain a title and visible H1.',
    async run(ctx) {
      const issues = [];
      for (const entry of keyPaths(ctx.fixtures).slice(0, 5)) {
        await ctx.goto(entry.path);
        const title = await ctx.page.title();
        const heading = await mainHeading(ctx.page).catch(() => '');
        if (!title || !heading) issues.push({ path: entry.path, title, heading });
      }
      assert(issues.length === 0, `Missing mobile title or H1: ${JSON.stringify(issues)}`, { issues });
      ctx.setActual('Home, characters, items, story and database expose titles and H1s on mobile.');
    }
  },
  {
    id: 'RSP-005',
    name: 'Splash art toggle works without layout shift on mobile',
    suite: 'responsive',
    tags: ['regression', 'mobile', 'assets'],
    severity: 'P2',
    viewport: 'mobile',
    preconditions: 'The mobile viewport is active and AXE (5006) has both animated and still splash art.',
    steps: [
      'Open /characters/5006 on the mobile viewport.',
      'Switch splash mode and back, checking the source, persisted preference and image bounding box.',
      'Assert the page does not overflow horizontally.'
    ],
    expected: 'The splash toggle is usable on mobile, switches instantly and does not shift the layout.',
    async run(ctx) {
      await ctx.goto('/characters/5006');
      const result = await exerciseSplashToggle(ctx.page);
      await assertNoRootOverflow(ctx.page, 'character detail');
      ctx.setActual(`Mobile splash toggle switched ${result.initial} -> ${result.toggled} with a stable bounding box.`);
    }
  }
];
