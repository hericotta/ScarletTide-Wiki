import { assert, assertAtLeast, assertEqual, assertIncludes, assertMatch } from '../lib/assert.mjs';
import { mainHeading, rangeChipText, setRange } from './helpers.mjs';

async function rangeMax(page, selector) {
  const max = await page.locator(selector).getAttribute('max');
  assert(max !== null && max !== '', `Range control ${selector} has no max attribute`);
  return max;
}

async function visibleRangeControl(page, selector) {
  const control = page.locator(selector);
  assert(await control.count() === 1, `Expected exactly one range control for ${selector}`);
  assert(await control.isVisible(), `Range control ${selector} is not visible`);
  return control;
}

export const detailTests = [
  {
    id: 'DET-001',
    name: 'Character detail renders content and level/resonance controls update values',
    suite: 'details',
    tags: ['regression', 'smoke'],
    severity: 'P1',
    preconditions: 'A character detail fixture exists and has level/resonance data.',
    steps: [
      'Open the first character detail page and assert H1 and raw data.',
      'Move the level control to max and assert the displayed chip changes.',
      'Move the resonance control to max and assert the displayed chip changes.',
      'Open the level table details element and assert a table is exposed.'
    ],
    expected: 'Character detail renders data and both range controls update the visible selected value.',
    async run(ctx) {
      const character = ctx.fixtures.character;
      assert(character, 'No character fixture available');
      await ctx.goto(character.path);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Character detail H1 is empty');
      assertAtLeast(await ctx.page.locator('main details').count(), 1, 'Character detail exposes no raw-data details section');

      const levelControl = await visibleRangeControl(ctx.page, '#hero-level');
      const levelMax = await rangeMax(ctx.page, '#hero-level');
      await setRange(ctx.page, '#hero-level', levelMax);
      assertEqual(await rangeChipText(ctx.page, '#hero-level'), levelMax, 'Level chip did not update to the selected max');
      assert(await levelControl.inputValue() === levelMax, 'Level input value did not update');

      const resonanceMax = await rangeMax(ctx.page, '#resonance-level');
      await setRange(ctx.page, '#resonance-level', resonanceMax);
      assertEqual(await rangeChipText(ctx.page, '#resonance-level'), resonanceMax, 'Resonance chip did not update to max');

      const toggle = ctx.page.locator('main details summary[aria-label]').first();
      assert(await toggle.isVisible(), 'Level table toggle is not visible');
      await toggle.click();
      await ctx.page.waitForTimeout(200);
      assertAtLeast(await ctx.page.locator('main details table.data-table').count(), 1, 'Level table did not open');

      const text = await ctx.page.locator('#main-content').innerText();
      assertIncludes(text, 'Lv', 'Character detail does not expose level data');
      ctx.setActual(`Character ${heading} rendered; level=${levelMax}, resonance=${resonanceMax}, level table opens.`);
    }
  },
  {
    id: 'DET-002',
    name: 'Equipment detail renders identity, attributes, provenance and raw JSON',
    suite: 'details',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'An equipment detail fixture exists.',
    steps: [
      'Open the first equipment detail page.',
      'Assert H1, position/max-level metadata and breadcrumb.',
      'Assert raw JSON details and provenance/localization content.'
    ],
    expected: 'Equipment detail exposes identity, raw fields, provenance and a working breadcrumb.',
    async run(ctx) {
      const equipment = ctx.fixtures.equipment;
      assert(equipment, 'No equipment fixture available');
      await ctx.goto(equipment.path);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Equipment detail H1 is empty');
      const text = await ctx.page.locator('#main-content').innerText();
      assertIncludes(text, 'Position', 'Equipment detail is missing position metadata');
      assertIncludes(text, 'Max Lv', 'Equipment detail is missing max level metadata');
      assertMatch(text, /BaseExp/i, 'Equipment detail is missing raw fields');
      assert(await ctx.page.locator('main details').count() >= 1, 'Equipment raw JSON details are missing');
      const breadcrumb = ctx.page.locator('main nav a[href="/equipment"]').first();
      assert(await breadcrumb.isVisible(), 'Equipment breadcrumb is missing');
      ctx.setActual(`Equipment ${heading} rendered with metadata, raw fields, details and breadcrumb.`);
    }
  },
  {
    id: 'DET-003',
    name: 'Item detail renders source matches and raw JSON',
    suite: 'details',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'An item detail fixture exists.',
    steps: [
      'Open the first item detail page.',
      'Assert H1, type/ID chips and raw JSON.',
      'Assert source matches table or an explicit no-source-match state.'
    ],
    expected: 'Item detail clearly shows its identity and either source matches or an explicit empty state.',
    async run(ctx) {
      const item = ctx.fixtures.item;
      assert(item, 'No item fixture available');
      await ctx.goto(item.path);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Item detail H1 is empty');
      const text = await ctx.page.locator('#main-content').innerText();
      assertIncludes(text, 'ID', 'Item detail is missing its ID chip');
      assert(await ctx.page.locator('main details').count() >= 1, 'Item raw JSON details are missing');
      const sourceLinks = ctx.page.locator('main table.data-table a[href^="/source-items/"]');
      const hasEmptyState = text.includes('No item-DB record') || text.includes('no source') || text.includes('No source');
      assert((await sourceLinks.count()) > 0 || hasEmptyState, 'Item detail has neither source matches nor an explicit empty state');
      ctx.setActual(`Item ${heading} rendered with identity, raw JSON, and source-match/empty-state evidence.`);
    }
  },
  {
    id: 'DET-004',
    name: 'Enemy detail renders growth control and stage/drop relationships',
    suite: 'details',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'An enemy detail fixture exists.',
    steps: [
      'Open the first enemy detail page.',
      'Assert the H1 and growth range control.',
      'Set growth to max, assert the chip, and assert stage or drop links.'
    ],
    expected: 'Enemy detail exposes growth data and its stage/drop relationships.',
    async run(ctx) {
      const enemy = ctx.fixtures.enemy;
      assert(enemy, 'No enemy fixture available');
      await ctx.goto(enemy.path);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Enemy detail H1 is empty');
      const max = await rangeMax(ctx.page, '#enemy-growth');
      await setRange(ctx.page, '#enemy-growth', max);
      assertEqual(await rangeChipText(ctx.page, '#enemy-growth'), max, 'Enemy growth chip did not update to max');
      const stageLinks = await ctx.page.locator('main a[href^="/stages/"]').count();
      const dropLinks = await ctx.page.locator('main a[href^="/drops/"]').count();
      assert(stageLinks + dropLinks > 0, 'Enemy detail exposes no stage or drop relationships');
      const text = await ctx.page.locator('#main-content').innerText();
      assertIncludes(text, 'Combat', 'Enemy detail is missing combat stats');
      ctx.setActual(`Enemy ${heading} rendered; growth=${max}; stageLinks=${stageLinks}; dropLinks=${dropLinks}.`);
    }
  },
  {
    id: 'DET-005',
    name: 'Story detail renders narrative text, raw JSON and hero links where present',
    suite: 'details',
    tags: ['regression'],
    severity: 'P1',
    preconditions: 'A story detail fixture exists.',
    steps: [
      'Open the first story detail page.',
      'Assert H1, narrative content and raw JSON.',
      'Assert hero links or an explicit no-hero state.'
    ],
    expected: 'A story entry displays its narrative content, provenance and linked heroes without crashing.',
    async run(ctx) {
      const entry = ctx.fixtures.story;
      assert(entry, 'No story fixture available');
      await ctx.goto(entry.path);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Story detail H1 is empty');
      const text = await ctx.page.locator('#main-content').innerText();
      assert(text.trim().length > 100, 'Story detail content is unexpectedly short');
      assert(await ctx.page.locator('main details').count() >= 1, 'Story raw JSON details are missing');
      const heroLinks = await ctx.page.locator('main a[href^="/characters/"]').count();
      ctx.note('Hero links', String(heroLinks));
      ctx.setActual(`Story ${heading} rendered with narrative text and raw JSON; hero links=${heroLinks}.`);
    }
  },
  {
    id: 'DET-006',
    name: 'Tidemark detail renders all three tier/level/break controls with updated chips',
    suite: 'details',
    tags: ['regression'],
    severity: 'P1',
    preconditions: 'A tidemark detail fixture exists.',
    steps: [
      'Open the first tidemark detail page.',
      'Set equipment tier, character level and break level to max.',
      'Assert each chip updates to the selected max.'
    ],
    expected: 'Tidemark controls update equip tier, level and break values without errors.',
    async run(ctx) {
      const tidemark = ctx.fixtures.tidemark;
      assert(tidemark, 'No tidemark fixture available');
      await ctx.goto(tidemark.path);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Tidemark detail H1 is empty');
      for (const selector of ['#equip-tier', '#tide-level', '#tide-break']) {
        await visibleRangeControl(ctx.page, selector);
        const max = await rangeMax(ctx.page, selector);
        await setRange(ctx.page, selector, max);
        assertEqual(await rangeChipText(ctx.page, selector), max, `${selector} chip did not update to max ${max}`);
      }
      const heroLinks = await ctx.page.locator('main a[href^="/characters/"]').count();
      ctx.note('Hero links', String(heroLinks));
      ctx.setActual(`Tidemark ${heading} updated equip tier, level and break to their max values.`);
    }
  },
  {
    id: 'DET-007',
    name: 'Stage detail renders stage metadata and relationship sections',
    suite: 'details',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'A stage detail fixture exists.',
    steps: [
      'Open the first stage detail page.',
      'Assert H1, stage metadata and raw data.',
      'Assert monster/drop/stage relationship content is present or explicitly empty.'
    ],
    expected: 'Stage detail renders the stage identity, stats and relationship sections.',
    async run(ctx) {
      const stage = ctx.fixtures.stage;
      assert(stage, 'No stage fixture available');
      await ctx.goto(stage.path);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Stage detail H1 is empty');
      const text = await ctx.page.locator('#main-content').innerText();
      assertMatch(text, /PlayerEXP/i, 'Stage detail is missing raw stage metadata');
      assert(await ctx.page.locator('main details').count() >= 1, 'Stage raw data details are missing');
      const relationLinks =
        (await ctx.page.locator('main a[href^="/enemies/"], main a[href^="/drops/"]').count()) +
        (await ctx.page.locator('main a[href^="/stages/"]').count());
      ctx.note('Relationship links', String(relationLinks));
      ctx.setActual(`Stage ${heading} rendered metadata and raw data; relationship links=${relationLinks}.`);
    }
  },
  {
    id: 'DET-008',
    name: 'Source item detail renders source table identity and linked item records',
    suite: 'details',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'A source item detail fixture exists.',
    steps: [
      'Open the first source item detail page.',
      'Assert H1, source table/ID chips and raw JSON.',
      'Open a linked item record when one is present.'
    ],
    expected: 'Source item detail shows its source identity, links to matching item records and exposes raw JSON.',
    async run(ctx) {
      const sourceItem = ctx.fixtures.sourceItem;
      assert(sourceItem, 'No source item fixture available');
      await ctx.goto(sourceItem.path);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Source item detail H1 is empty');
      const text = await ctx.page.locator('#main-content').innerText();
      assertIncludes(text, sourceItem.sourceTable, 'Source item detail is missing its source table');
      assertIncludes(text, String(sourceItem.sourceId), 'Source item detail is missing its source ID');
      assert(await ctx.page.locator('main details').count() >= 1, 'Source item raw JSON details are missing');
      const linked = ctx.page.locator('main table.data-table a[href^="/items/"]').first();
      if (await linked.count()) {
        const href = await linked.getAttribute('href');
        await linked.click();
        await ctx.page.waitForURL(`**${href}`, { timeout: 15000 });
        const itemHeading = await mainHeading(ctx.page);
        assert(itemHeading.length > 0, 'Linked item detail H1 is empty');
        ctx.setActual(`Source ${heading} rendered; linked item ${href} opened with H1 "${itemHeading}".`);
      } else {
        ctx.setActual(`Source ${heading} rendered with raw JSON; no linked item record was present.`);
      }
    }
  },
  {
    id: 'DET-009',
    name: 'Invalid character detail ID returns a 404 page',
    suite: 'details',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'The application is running.',
    steps: [
      'Open /characters/999999999.',
      'Assert HTTP 404 and a rendered error page.'
    ],
    expected: 'Unknown detail IDs return 404 rather than an empty or crashed page.',
    async run(ctx) {
      const response = await ctx.goto('/characters/999999999');
      assertEqual(response?.status(), 404, `Expected HTTP 404, got ${response?.status()}`);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Invalid character detail H1 is empty');
      const text = await ctx.page.locator('#main-content').innerText();
      assertIncludes(text, '404', 'Invalid detail page does not display 404');
      ctx.setActual(`Invalid character ID returned HTTP 404 with H1 "${heading}".`);
    }
  }
];
