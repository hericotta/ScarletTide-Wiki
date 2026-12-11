import { assert, assertAtLeast, assertEqual, assertIncludes } from '../lib/assert.mjs';
import { mainHeading, rangeChipText, setRange, exerciseSplashToggle } from './helpers.mjs';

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

async function assertNoTechnicalExposure(page, label) {
  const text = await page.locator('#main-content').innerText();
  for (const pattern of [
    /\braw JSON\b/i,
    /\bprovenance\b/i,
    /\bsource key\b/i,
    /\bcomposite key\b/i,
    /\bdataName\b/i,
    /\bID\s+\d{3,}\b/
  ]) {
    assert(!pattern.test(text), `${label} exposes technical metadata matching ${pattern}`);
  }
  assertEqual(
    await page.locator('main details pre').count(),
    0,
    `${label} exposes a raw JSON/pre block inside a details element`
  );
  return text;
}

export const detailTests = [
  {
    id: 'DET-001',
    name: 'Character detail tabs expose level/resonance controls and update values',
    suite: 'details',
    tags: ['regression', 'smoke'],
    severity: 'P1',
    preconditions: 'A character detail fixture exists and has level/resonance data.',
    steps: [
      'Open the first character detail page and assert H1.',
      'Open the Skills tab, assert the 44px skill icon, and move resonance to max.',
      'Open the progression tab, move level to max, and open the progression table.',
      'Toggle splash art mode when both asset forms exist.'
    ],
    expected: 'Character detail tabs expose both range controls and the selected values update in place.',
    async run(ctx) {
      const character = ctx.fixtures.character;
      assert(character, 'No character fixture available');
      await ctx.goto(character.path);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Character detail H1 is empty');
      await ctx.page.locator('[data-section-tabs]').waitFor({ state: 'visible', timeout: 15000 });

      await ctx.page.locator('#tab-skills').click();
      await ctx.page.locator('#panel-skills').waitFor({ state: 'visible', timeout: 15000 });

      const skillIcon = ctx.page.locator('[data-skill-icon]').first();
      assertAtLeast(await ctx.page.locator('[data-skill-icon]').count(), 1, 'No standardized skill icon found');
      const iconBox = await skillIcon.boundingBox();
      assertEqual(Math.round(iconBox?.width ?? 0), 44, 'Skill icon width is not 44px');
      assertEqual(Math.round(iconBox?.height ?? 0), 44, 'Skill icon height is not 44px');

      const resonanceMax = await rangeMax(ctx.page, '#resonance-level');
      await setRange(ctx.page, '#resonance-level', resonanceMax);
      assertEqual(await rangeChipText(ctx.page, '#resonance-level'), resonanceMax, 'Resonance chip did not update to max');

      await ctx.page.locator('#tab-progression').click();
      await ctx.page.locator('#panel-progression').waitFor({ state: 'visible', timeout: 15000 });
      const levelControl = await visibleRangeControl(ctx.page, '#hero-level');
      const levelMax = await rangeMax(ctx.page, '#hero-level');
      await setRange(ctx.page, '#hero-level', levelMax);
      assertEqual(await rangeChipText(ctx.page, '#hero-level'), levelMax, 'Level chip did not update to the selected max');
      assert(await levelControl.inputValue() === levelMax, 'Level input value did not update');

      const toggle = ctx.page.locator('#panel-progression details summary[aria-label]').first();
      assert(await toggle.isVisible(), 'Level table toggle is not visible');
      await toggle.click();
      await ctx.page.waitForTimeout(200);
      assertAtLeast(await ctx.page.locator('#panel-progression details table.data-table').count(), 1, 'Level table did not open');

      const splashToggle = ctx.page.locator('[data-splash-toggle]').first();
      if (await splashToggle.count()) {
        const figure = ctx.page.locator('figure[data-splash-mode]').first();
        const splashImage = figure.locator('img').first();
        const round = (value) => Math.round(value ?? 0);
        const before = {
          pressed: await splashToggle.getAttribute('aria-pressed'),
          mode: await figure.getAttribute('data-splash-mode'),
          src: await splashImage.getAttribute('src'),
          box: await splashImage.boundingBox()
        };
        await splashToggle.click();
        await ctx.page.waitForTimeout(150);
        const after = {
          pressed: await splashToggle.getAttribute('aria-pressed'),
          mode: await figure.getAttribute('data-splash-mode'),
          src: await splashImage.getAttribute('src'),
          box: await splashImage.boundingBox()
        };
        assert(before.pressed !== after.pressed, 'Splash art mode toggle did not change state');
        assert(before.mode !== after.mode, 'Splash art mode attribute did not change');
        assert(before.src !== after.src, 'Splash art image source did not change');
        assertEqual(round(after.box?.width), round(before.box?.width), 'Splash toggle changed the image width (layout shift)');
        assertEqual(round(after.box?.height), round(before.box?.height), 'Splash toggle changed the image height (layout shift)');
        assertEqual(
          await ctx.page.evaluate(() => localStorage.getItem('st-splash-mode')),
          after.mode,
          'Splash mode preference was not persisted'
        );
      }

      const text = await ctx.page.locator('#main-content').innerText();
      assert(/level|lv|cấp/i.test(text), 'Character detail does not expose level data');
      ctx.setActual(`Character ${heading} rendered; level=${levelMax}, resonance=${resonanceMax}, progression table opens.`);
    }
  },
  {
    id: 'DET-002',
    name: 'Equipment detail renders game metadata without raw JSON or provenance',
    suite: 'details',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'An equipment detail fixture exists.',
    steps: [
      'Open the first equipment detail page.',
      'Assert H1, position/max-level metadata and breadcrumb.',
      'Assert no raw JSON, provenance or source-key content is exposed.'
    ],
    expected: 'Equipment detail exposes useful game metadata and a working breadcrumb without technical source data.',
    async run(ctx) {
      const equipment = ctx.fixtures.equipment;
      assert(equipment, 'No equipment fixture available');
      await ctx.goto(equipment.path);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Equipment detail H1 is empty');
      const text = await assertNoTechnicalExposure(ctx.page, 'Equipment detail');
      assertIncludes(text, 'Position', 'Equipment detail is missing position metadata');
      assertIncludes(text, 'Max level', 'Equipment detail is missing max level metadata');
      const breadcrumb = ctx.page.locator('main nav a[href="/equipment"]').first();
      assert(await breadcrumb.isVisible(), 'Equipment breadcrumb is missing');
      ctx.setActual(`Equipment ${heading} rendered with game metadata and breadcrumb; no raw JSON/provenance exposed.`);
    }
  },
  {
    id: 'DET-003',
    name: 'Item detail renders source matches without raw JSON or identity metadata',
    suite: 'details',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'An item detail fixture exists.',
    steps: [
      'Open the first item detail page.',
      'Assert H1 and the public item presentation.',
      'Assert source-match links or an explicit no-source-match state, with no raw JSON.'
    ],
    expected: 'Item detail clearly shows its identity and either source matches or an explicit empty state, without technical metadata.',
    async run(ctx) {
      const item = ctx.fixtures.item;
      assert(item, 'No item fixture available');
      await ctx.goto(item.path);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Item detail H1 is empty');
      const text = await assertNoTechnicalExposure(ctx.page, 'Item detail');
      const sourceLinks = ctx.page.locator('main a[href^="/source-items/"]');
      const hasEmptyState = /no item-DB record|no source|no source match/i.test(text);
      assert((await sourceLinks.count()) > 0 || hasEmptyState, 'Item detail has neither source matches nor an explicit empty state');
      ctx.setActual(`Item ${heading} rendered with source-match/empty-state evidence; no raw JSON or identity metadata exposed.`);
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
    name: 'Story detail renders narrative text and hero links without raw JSON',
    suite: 'details',
    tags: ['regression'],
    severity: 'P1',
    preconditions: 'A story detail fixture exists.',
    steps: [
      'Open the first story detail page.',
      'Assert H1 and narrative content.',
      'Assert no raw JSON or source metadata, and note hero links.'
    ],
    expected: 'A story entry displays its narrative content and linked heroes without technical metadata.',
    async run(ctx) {
      const entry = ctx.fixtures.story;
      assert(entry, 'No story fixture available');
      await ctx.goto(entry.path);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Story detail H1 is empty');
      const text = await assertNoTechnicalExposure(ctx.page, 'Story detail');
      assert(text.trim().length > 100, 'Story detail content is unexpectedly short');
      const heroLinks = await ctx.page.locator('main a[href^="/characters/"]').count();
      ctx.note('Hero links', String(heroLinks));
      ctx.setActual(`Story ${heading} rendered with narrative text; no raw JSON/source metadata exposed; hero links=${heroLinks}.`);
    }
  },
  {
    id: 'DET-006',
    name: 'Tidemark detail keeps equipment and level controls and has no ascension control',
    suite: 'details',
    tags: ['regression'],
    severity: 'P1',
    preconditions: 'A tidemark detail fixture exists.',
    steps: [
      'Open the first tidemark detail page.',
      'Set equipment tier and character level to max and assert their chips update.',
      'Assert #tide-break does not exist and exactly two range controls remain.'
    ],
    expected: 'Tidemark controls update equip tier and level, while the ascension slider is gone.',
    async run(ctx) {
      const tidemark = ctx.fixtures.tidemark;
      assert(tidemark, 'No tidemark fixture available');
      await ctx.goto(tidemark.path);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Tidemark detail H1 is empty');
      for (const selector of ['#equip-tier', '#tide-level']) {
        await visibleRangeControl(ctx.page, selector);
        const max = await rangeMax(ctx.page, selector);
        await setRange(ctx.page, selector, max);
        assertEqual(await rangeChipText(ctx.page, selector), max, `${selector} chip did not update to max ${max}`);
      }
      assertEqual(await ctx.page.locator('#tide-break').count(), 0, 'Ascension slider still rendered');
      assertEqual(await ctx.page.locator('main input[type="range"]').count(), 2, 'Expected only equipment and level range controls');
      const stats = ctx.page.locator('[data-tide-stats]');
      assert(!/Đột phá|Breakthrough|Ascension/i.test(await stats.innerText()), 'Character breakthrough data still rendered in Tidemark stats');
      await setRange(ctx.page, '#tide-level', 1);
      const percentsAt1 = (await stats.innerText()).match(/[\d.,]+%/g) ?? [];
      const max = await rangeMax(ctx.page, '#tide-level');
      await setRange(ctx.page, '#tide-level', max);
      const percentsAtMax = (await stats.innerText()).match(/[\d.,]+%/g) ?? [];
      assert(percentsAt1.length > 0, 'Expected percentage stats at level 1 for this Tidemark');
      assert(percentsAtMax.length > 0, 'Expected percentage stats at max level');
      assert(
        JSON.stringify(percentsAt1) !== JSON.stringify(percentsAtMax),
        `Percentage stats did not update with level: ${percentsAt1.join(',')} vs ${percentsAtMax.join(',')}`
      );
      ctx.setActual(`Tidemark ${heading}: percent stats ${percentsAt1.join(',')} at L1 -> ${percentsAtMax.join(',')} at L${max}; no breakthrough data.`);
    }
  },
  {
    id: 'DET-014',
    // Visits all 20 entries; the default 90s per-test budget is too small.
    timeoutMs: 240000,
    name: 'Every Tidemark detail page shares the refactored profile contract',
    suite: 'details',
    tags: ['regression', 'completeness'],
    severity: 'P1',
    preconditions: 'The tidemark list and all tidemark detail entries are available.',
    steps: [
      'Open /tide-scars and collect every tidemark detail link.',
      'Visit each detail page.',
      'Assert linked-character link, closed story accordion, unified stat panel and profile section.',
      'Assert no talent/ascension sliders and no level/talent count badges.'
    ],
    expected: 'All Tidemark detail entries inherit the same shared layout with story collapsed by default.',
    async run(ctx) {
      await ctx.goto('/tide-scars');
      const hrefs = await ctx.page
        .locator('main a[href^="/tide-scars/"]')
        .evaluateAll((links) => [...new Set(links.map((link) => link.getAttribute('href')))]);
      const expected = ctx.fixtures.dataPresent.tidemarks;
      assertEqual(hrefs.length, expected, `Expected ${expected} tidemark detail links, found ${hrefs.length}`);
      let storyCount = 0;
      for (const href of hrefs) {
        await ctx.goto(href);
        const heading = await mainHeading(ctx.page);
        assert(heading.length > 0, `${href} has an empty H1`);
        assertEqual(await ctx.page.locator('[data-tide-hero]').count(), 1, `${href} lost the linked-character link`);
        assertEqual(await ctx.page.locator('[data-tide-stats]').count(), 1, `${href} lacks the unified stat panel`);
        assertEqual(await ctx.page.locator('[data-tide-profile]').count(), 1, `${href} lacks the profile section`);
        assertEqual(await ctx.page.locator('#tide-break').count(), 0, `${href} still renders the ascension slider`);
        assertEqual(await ctx.page.locator('main input[type="range"]').count(), 2, `${href} should keep exactly equip + level sliders`);
        const statsText = await ctx.page.locator('[data-tide-stats]').innerText();
        assert(!/Đột phá|Breakthrough|Ascension/i.test(statsText), `${href} still renders character breakthrough data`);
        const story = ctx.page.locator('[data-tide-story]');
        if (await story.count()) {
          storyCount += 1;
          assertEqual(await story.getAttribute('open'), null, `${href} story is expanded by default`);
        }
        const headerText = await ctx.page.locator('section.panel > div').first().innerText();
        assert(!/\d+\s+(levels|talents)/i.test(headerText), `${href} still shows level/talent count badges`);
      }
      assertEqual(storyCount, expected, `Expected story accordions on all ${expected} entries, found ${storyCount}`);
      ctx.setActual(`Checked all ${hrefs.length} tidemark detail pages: shared layout, closed story, no talent/ascension UI.`);
    }
  },
  {
    id: 'DET-007',
    name: 'Stage detail renders game metadata without raw data or technical identifiers',
    suite: 'details',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'A stage detail fixture exists.',
    steps: [
      'Open the first stage detail page.',
      'Assert H1 and stage stats.',
      'Assert no raw data, prefab/icon or internal identifier blocks.'
    ],
    expected: 'Stage detail renders the stage identity, stats and relationship sections without technical metadata.',
    async run(ctx) {
      const stage = ctx.fixtures.stage;
      assert(stage, 'No stage fixture available');
      await ctx.goto(stage.path);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Stage detail H1 is empty');
      const text = await assertNoTechnicalExposure(ctx.page, 'Stage detail');
      assert(/player exp/i.test(text), 'Stage detail is missing the Player EXP stat');
      assert(!/\bPrefab\b/i.test(text), 'Stage detail exposes prefab metadata');
      const relationLinks =
        (await ctx.page.locator('main a[href^="/enemies/"], main a[href^="/drops/"]').count()) +
        (await ctx.page.locator('main a[href^="/stages/"]').count());
      ctx.note('Relationship links', String(relationLinks));
      ctx.setActual(`Stage ${heading} rendered game metadata; no raw data/technical identifiers exposed; relationship links=${relationLinks}.`);
    }
  },
  {
    id: 'DET-008',
    name: 'Source item detail renders linked item records without source metadata',
    suite: 'details',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'A source item detail fixture exists.',
    steps: [
      'Open the first source item detail page.',
      'Assert H1 and the public presentation with no source table/ID or raw JSON.',
      'Open a linked item record when one is present.'
    ],
    expected: 'Source item detail links to matching item records without exposing technical source metadata.',
    async run(ctx) {
      const sourceItem = ctx.fixtures.sourceItem;
      assert(sourceItem, 'No source item fixture available');
      await ctx.goto(sourceItem.path);
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Source item detail H1 is empty');
      await assertNoTechnicalExposure(ctx.page, 'Source item detail');
      const linked = ctx.page.locator('main a[href^="/items/"]').first();
      if (await linked.count()) {
        const href = await linked.getAttribute('href');
        await linked.click();
        await ctx.page.waitForURL(`**${href}`, { timeout: 15000 });
        const itemHeading = await mainHeading(ctx.page);
        assert(itemHeading.length > 0, 'Linked item detail H1 is empty');
        ctx.setActual(`Source ${heading} rendered; linked item opened with H1 "${itemHeading}".`);
      } else {
        ctx.setActual(`Source ${heading} rendered without technical metadata; no linked item record was present.`);
      }
    }
  },
  {
    id: 'DET-010',
    name: 'Public entity detail pages do not expose raw JSON or technical source metadata',
    suite: 'details',
    tags: ['regression', 'security'],
    severity: 'P1',
    preconditions: 'Normalized data and detail fixtures exist.',
    steps: [
      'Open each representative public detail page.',
      'Assert no raw JSON/pre block inside details.',
      'Assert no provenance, source key, dataName, composite key or internal ID chip is visible.'
    ],
    expected: 'Public entity details stay user-facing while the API and admin keep access to underlying data.',
    async run(ctx) {
      const entities = [
        ['character', ctx.fixtures.character],
        ['equipment', ctx.fixtures.equipment],
        ['item', ctx.fixtures.item],
        ['enemy', ctx.fixtures.enemy],
        ['story', ctx.fixtures.story],
        ['tidemark', ctx.fixtures.tidemark],
        ['stage', ctx.fixtures.stage],
        ['source item', ctx.fixtures.sourceItem]
      ];
      const checked = [];
      for (const [label, entity] of entities) {
        if (!entity?.path) continue;
        await ctx.goto(entity.path);
        await mainHeading(ctx.page);
        await assertNoTechnicalExposure(ctx.page, `${label} detail`);
        checked.push(label);
      }
      assertAtLeast(checked.length, 6, `Expected at least 6 detail fixtures, checked ${checked.length}`);
      ctx.setActual(`Checked ${checked.join(', ')} for raw JSON and technical metadata exposure.`);
    }
  },
  {
    id: 'DET-011',
    name: 'Character detail tabs use ARIA tab semantics and keyboard navigation',
    suite: 'details',
    tags: ['regression', 'accessibility'],
    severity: 'P1',
    preconditions: 'A character detail fixture exists.',
    steps: [
      'Open the character detail page and locate the section tablist.',
      'Assert exactly one selected tab and matching tabpanel.',
      'Focus the selected tab, press ArrowRight, and assert selection and panel visibility move.'
    ],
    expected: 'The section bar behaves as an accessible horizontal tablist with roving selection.',
    async run(ctx) {
      const character = ctx.fixtures.character;
      assert(character, 'No character fixture available');
      await ctx.goto(character.path);
      const tablist = ctx.page.locator('[data-section-tabs]');
      await tablist.waitFor({ state: 'visible', timeout: 15000 });
      assertEqual(await tablist.locator('[role="tab"]').count(), 3, 'Expected three character detail tabs');
      assertEqual(await tablist.locator('[role="tab"][aria-selected="true"]').count(), 1, 'Expected exactly one selected tab');

      const first = tablist.locator('[role="tab"]').first();
      await first.focus();
      await ctx.page.keyboard.press('ArrowRight');
      await ctx.page.waitForTimeout(150);
      const selected = tablist.locator('[role="tab"][aria-selected="true"]');
      assertEqual(await selected.count(), 1, 'Keyboard navigation left zero or multiple selected tabs');
      assert((await selected.getAttribute('id')) !== 'tab-skills', 'ArrowRight did not move tab selection');
      const panelId = await selected.getAttribute('aria-controls');
      assert(panelId, 'Selected tab has no aria-controls target');
      assert(await ctx.page.locator(`#${panelId}`).isVisible(), 'Selected tab panel is not visible');
      assert(!(await ctx.page.locator('#panel-skills').isVisible()), 'Inactive skills panel remains visible');
      ctx.setActual(`Tablist moved to ${await selected.getAttribute('id')} with ${panelId} visible.`);
    }
  },
  {
    id: 'DET-012',
    name: 'Entity detail breadcrumbs share one landmark and current-page semantics',
    suite: 'details',
    tags: ['regression', 'accessibility'],
    severity: 'P2',
    preconditions: 'Equipment and skill detail fixtures exist.',
    steps: [
      'Open each representative entity detail page.',
      'Assert one breadcrumb landmark.',
      'Assert exactly one aria-current page item and at least one back link.'
    ],
    expected: 'Detail pages use the shared breadcrumb primitive with consistent landmark and current-page semantics.',
    async run(ctx) {
      const entities = [
        ['equipment', ctx.fixtures.equipment],
        ['skill', ctx.fixtures.skill]
      ];
      for (const [label, entity] of entities) {
        assert(entity, `No ${label} fixture available`);
        await ctx.goto(entity.path);
        const breadcrumb = ctx.page.locator('nav[aria-label="Breadcrumb"]');
        assertEqual(await breadcrumb.count(), 1, `${label} detail has no single breadcrumb landmark`);
        assert(await breadcrumb.first().isVisible(), `${label} breadcrumb is not visible`);
        assertEqual(
          await breadcrumb.locator('[aria-current="page"]').count(),
          1,
          `${label} breadcrumb does not expose exactly one current page`
        );
        assertAtLeast(await breadcrumb.locator('a[href]').count(), 1, `${label} breadcrumb has no back link`);
      }
      ctx.setActual('Equipment and skill detail breadcrumbs expose one landmark, one current page and a back link.');
    }
  },
  {
    id: 'DET-013',
    name: 'Entity detail headers share one hierarchy and one H1',
    suite: 'details',
    tags: ['regression', 'accessibility'],
    severity: 'P2',
    preconditions: 'Equipment, skill and story detail fixtures exist.',
    steps: [
      'Open each representative entity detail page.',
      'Assert exactly one shared detail header.',
      'Assert the header owns the only H1 and at least one identity chip where applicable.'
    ],
    expected: 'Detail headers use the shared hierarchy without duplicate H1s or stray header markup.',
    async run(ctx) {
      const entities = [
        ['equipment', ctx.fixtures.equipment, true],
        ['skill', ctx.fixtures.skill, true],
        ['story', ctx.fixtures.story, false]
      ];
      for (const [label, entity, expectChip] of entities) {
        assert(entity, `No ${label} fixture available`);
        await ctx.goto(entity.path);
        const header = ctx.page.locator('[data-detail-header]');
        assertEqual(await header.count(), 1, `${label} detail does not expose exactly one shared header`);
        assertEqual(await ctx.page.locator('h1').count(), 1, `${label} detail has more than one H1`);
        assertEqual(await header.locator('h1').count(), 1, `${label} header does not own the H1`);
        assert(await header.locator('h1').first().isVisible(), `${label} header H1 is not visible`);
        if (expectChip) {
          assertAtLeast(await header.locator('.chip').count(), 1, `${label} header exposes no identity chip`);
        }
      }
      ctx.setActual('Equipment, skill and story detail headers each expose one shared header and one H1.');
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
  },
  {
    id: 'DET-015',
    name: 'Splash art toggle switches, persists and keeps layout stable',
    suite: 'details',
    tags: ['regression', 'assets'],
    severity: 'P2',
    preconditions: 'AXE (character 5006) and Tidemark 500601 have both animated and still splash art; /tide-scars/300301 has only a still.',
    steps: [
      'Open /characters/5006 and assert the splash mode toggle exists.',
      'Switch mode and back, checking src, data-splash-mode, localStorage and the image bounding box.',
      'Repeat on /tide-scars/500601.',
      'Open /tide-scars/300301 and assert no dead toggle is rendered.'
    ],
    expected: 'The toggle only appears when both forms exist, switches instantly without layout shift and persists the preference.',
    async run(ctx) {
      await ctx.goto('/characters/5006');
      const character = await exerciseSplashToggle(ctx.page);
      await ctx.goto('/tide-scars/500601');
      const tidemark = await exerciseSplashToggle(ctx.page);
      await ctx.goto('/tide-scars/300301');
      assertEqual(
        await ctx.page.locator('[data-splash-toggle]').count(),
        0,
        'Still-only Tidemark page shows a dead toggle'
      );
      ctx.setActual(
        `Character switched ${character.initial} -> ${character.toggled}; Tidemark switched ${tidemark.initial} -> ${tidemark.toggled}; still-only page had no toggle.`
      );
    }
  }
];
