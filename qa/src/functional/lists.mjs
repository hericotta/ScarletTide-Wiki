import { assert, assertAtLeast, assertEqual, assertIncludes } from '../lib/assert.mjs';
import { cards, mainHeading, resultLinks, selectFirstNonEmpty, submitForm } from './helpers.mjs';

function tableRows(page) {
  return page.locator('main table.data-table tbody tr');
}

export const listTests = [
  {
    id: 'CHAR-001',
    name: 'Character list renders every character and valid detail links',
    suite: 'modules',
    tags: ['regression', 'smoke'],
    severity: 'P1',
    preconditions: 'The characters dataset contains 22 records.',
    steps: [
      'Open /characters.',
      'Assert H1, total count text and all expected character cards.',
      'Assert every card links to /characters/<id>.'
    ],
    expected: 'The character list renders all 22 records with valid detail links.',
    async run(ctx) {
      await ctx.goto('/characters');
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Character list H1 is empty');
      const count = await cards(ctx.page, '/characters/').count();
      const expected = ctx.fixtures.meta?.counts?.characters ?? 22;
      assertEqual(count, expected, `Expected ${expected} character cards, got ${count}`);
      const hrefs = await cards(ctx.page, '/characters/').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
      const invalid = hrefs.filter((href) => !/^\/characters\/\d+$/.test(href ?? ''));
      assertEqual(invalid.length, 0, `Invalid character detail links: ${invalid.slice(0, 5).join(', ')}`);
      ctx.setActual(`${count} character cards rendered under H1 "${heading}" with valid detail links.`);
    }
  },
  {
    id: 'CHAR-002',
    name: 'Character search filter narrows results to the expected character',
    suite: 'modules',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'A character named Rydon (ID 3001) exists.',
    steps: [
      'Open /characters and enter Rydon in the list search.',
      'Apply the form and assert q is in the URL.',
      'Assert the expected character card remains and other cards are filtered out.'
    ],
    expected: 'Searching the character list returns the matching character and no unrelated results.',
    async run(ctx) {
      await ctx.goto('/characters');
      const form = ctx.page.locator('main form[method="GET"]').first();
      await form.locator('input[name="q"]').fill('Rydon');
      await submitForm(ctx.page, form);
      assertEqual(new URL(ctx.page.url()).searchParams.get('q'), 'Rydon', 'Character search query missing from URL');
      const links = await cards(ctx.page, '/characters/').evaluateAll((items) => items.map((item) => item.getAttribute('href')));
      assertAtLeast(links.length, 1, 'Character search returned no cards');
      assert(links.includes('/characters/3001'), `Rydon search did not return /characters/3001: ${links.join(', ')}`);
      assert(links.length < (ctx.fixtures.meta?.counts?.characters ?? 22), 'Character search did not reduce the result set');
      ctx.setActual(`q=Rydon returned ${links.length} card(s), including /characters/3001.`);
    }
  },
  {
    id: 'CHAR-003',
    name: 'Character rarity filter only returns matching rarity badges',
    suite: 'modules',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'The characters dataset exposes at least one rarity facet.',
    steps: [
      'Open /characters.',
      'Select the first non-empty rarity and submit.',
      'Assert the URL and every visible card badge match the selected rarity.'
    ],
    expected: 'Every card after rarity filtering carries the chosen rarity badge.',
    async run(ctx) {
      await ctx.goto('/characters');
      const form = ctx.page.locator('main form[method="GET"]').first();
      const rarity = await selectFirstNonEmpty(ctx.page, 'main select[name="rarity"]');
      await submitForm(ctx.page, form);
      assertEqual(new URL(ctx.page.url()).searchParams.get('rarity'), rarity, 'Rarity missing from URL');
      const cardCount = await cards(ctx.page, '/characters/').count();
      assertAtLeast(cardCount, 1, `Rarity ${rarity} returned no characters`);
      const texts = await cards(ctx.page, '/characters/').evaluateAll((items) => items.map((item) => item.innerText));
      const stars = '★'.repeat(Number(rarity));
      const invalid = texts.filter((text) => !text.includes(stars) || text.includes(`${rarity}★`));
      assertEqual(invalid.length, 0, `${invalid.length} card(s) did not display ${stars} (or still showed ${rarity}★)`);
      ctx.setActual(`Rarity ${rarity} returned ${cardCount} cards, all with ${stars} and no numeric prefix.`);
    }
  },
  {
    id: 'CHAR-004',
    name: 'Character sorting control submits sort=name without losing the result set',
    suite: 'modules',
    tags: ['regression'],
    severity: 'P3',
    preconditions: 'The character list is loaded.',
    steps: [
      'Open /characters.',
      'Select the name sort option and submit the form.',
      'Assert sort=name is in the URL and the full result count remains.'
    ],
    expected: 'The sort control performs a stable list query and preserves all records.',
    async run(ctx) {
      await ctx.goto('/characters');
      const form = ctx.page.locator('main form[method="GET"]').first();
      await form.locator('select[name="sort"]').selectOption('name');
      await submitForm(ctx.page, form);
      assertEqual(new URL(ctx.page.url()).searchParams.get('sort'), 'name', 'Sort parameter missing from URL');
      const count = await cards(ctx.page, '/characters/').count();
      const expected = ctx.fixtures.meta?.counts?.characters ?? 22;
      assertEqual(count, expected, `Sorting changed the number of character cards: ${count} vs ${expected}`);
      ctx.setActual(`sort=name kept all ${count} character cards visible.`);
    }
  },
  {
    id: 'CHAR-005',
    name: 'Character list shows an empty state when no character matches',
    suite: 'modules',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'The character list is loaded.',
    steps: [
      'Open /characters and search for a unique nonsense string.',
      'Assert zero cards and a visible empty state.'
    ],
    expected: 'A no-match filter renders no fabricated cards and shows an explanatory empty state.',
    async run(ctx) {
      await ctx.goto('/characters?q=zzzz-no-character-20261208');
      assertEqual(await cards(ctx.page, '/characters/').count(), 0, 'No-match character filter rendered cards');
      const text = await ctx.page.locator('#main-content').innerText();
      assert(text.trim().length > 20, 'No-match character page has no empty-state text');
      ctx.setActual('No-match character query rendered zero cards and an empty state.');
    }
  },
  {
    id: 'EQUIP-001',
    name: 'Equipment rarity filter and card-to-detail navigation work',
    suite: 'modules',
    tags: ['regression'],
    severity: 'P1',
    preconditions: 'Equipment data contains at least one rarity facet.',
    steps: [
      'Open /equipment and assert the first page of cards.',
      'Apply the first rarity filter and verify matching badges.',
      'Click the first filtered card and assert a working equipment detail page.'
    ],
    expected: 'Equipment filtering yields matching cards and card clicks open the correct detail page.',
    async run(ctx) {
      await ctx.goto('/equipment');
      assertAtLeast(await ctx.page.locator('main [data-equip-piece]').count(), 1, 'Equipment list rendered no pieces');
      assertAtLeast(await ctx.page.locator('main [data-equipment-set]').count(), 1, 'Equipment list rendered no set entries');
      assertAtLeast(await ctx.page.locator('main [data-equipment-set] [data-rarity-stars]').count(), 1, 'Equipment set entries show no rarity stars');
      const form = ctx.page.locator('main form[method="GET"]').first();
      const rare = await selectFirstNonEmpty(ctx.page, 'main select[name="rare"]');
      await submitForm(ctx.page, form);
      assertEqual(new URL(ctx.page.url()).searchParams.get('rare'), rare, 'Equipment rarity missing from URL');
      const filtered = ctx.page.locator('main [data-equip-piece]');
      const count = await filtered.count();
      assertAtLeast(count, 1, `Equipment rarity ${rare} returned no pieces`);
      const texts = await filtered.evaluateAll((items) => items.map((item) => item.innerText));
      const stars = '★'.repeat(Number(rare));
      const invalid = texts.filter((text) => !text.includes(stars) || text.includes(`${rare}★`));
      assertEqual(invalid.length, 0, `${invalid.length} equipment card(s) lacked ${stars} (or still showed ${rare}★)`);
      const firstHref = await filtered.first().getAttribute('href');
      await filtered.first().click();
      await ctx.page.waitForURL(`**${firstHref}`, { timeout: 15000 });
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Equipment detail H1 is empty');
      ctx.setActual(`${count} cards matched rarity ${rare}; ${firstHref} opened with H1 "${heading}".`);
    }
  },
  {
    id: 'ITEM-001',
    name: 'Item database and source tab load records and the source table filter works',
    suite: 'modules',
    tags: ['regression', 'smoke'],
    severity: 'P1',
    preconditions: 'Items and source items data are built.',
    steps: [
      'Open /items and assert the item database cards.',
      'Switch to the source tab and assert source cards.',
      'Apply the first source table and assert filtered source records.'
    ],
    expected: 'Both item tabs render records, and the source table filter returns non-empty matching records.',
    async run(ctx) {
      await ctx.goto('/items');
      const itemCount = await cards(ctx.page, '/items/').count();
      assertAtLeast(itemCount, 30, `Item database first page rendered only ${itemCount} cards`);
      const sourceTab = ctx.page.locator('main a[href="/items?tab=source"]').first();
      await sourceTab.click();
      await ctx.page.waitForURL((url) => url.pathname === '/items' && url.searchParams.get('tab') === 'source', {
        timeout: 15000
      });
      await ctx.page.waitForSelector('#main-content');
      const sourceCount = await cards(ctx.page, '/source-items/').count();
      assertAtLeast(sourceCount, 30, `Source tab rendered only ${sourceCount} cards`);
      const form = ctx.page.locator('main form[method="GET"]').first();
      const table = await selectFirstNonEmpty(ctx.page, 'main select[name="table"]');
      await submitForm(ctx.page, form);
      const url = new URL(ctx.page.url());
      assertEqual(url.searchParams.get('table'), table, 'Source table filter missing from URL');
      assertEqual(url.searchParams.get('tab'), 'source', 'Source tab was lost after filtering');
      const filtered = await cards(ctx.page, '/source-items/').count();
      assertAtLeast(filtered, 1, `Source table ${table} returned no cards`);
      ctx.setActual(`Item tab=${itemCount} cards; source tab=${sourceCount}; table ${table} returned ${filtered}.`);
    }
  },
  {
    id: 'ITEM-002',
    name: 'Item type filter narrows the item database and detail links work',
    suite: 'modules',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'Item data exposes type facets.',
    steps: [
      'Open /items.',
      'Select the first non-empty item type and submit.',
      'Assert matching card subtitles show the localized type label (never the raw token) and open the first item detail page.'
    ],
    expected: 'The type filter returns only items of that type, cards display the localized type label, and the item detail route loads.',
    async run(ctx) {
      await ctx.goto('/items');
      const form = ctx.page.locator('main form[method="GET"]').first();
      const type = await selectFirstNonEmpty(ctx.page, 'main select[name="type"]');
      const typeLabel = (
        await ctx.page.locator(`main select[name="type"] option[value="${type}"]`).textContent()
      )?.trim();
      assert(typeLabel && typeLabel.length > 0, 'Selected item type option has no visible label');
      await submitForm(ctx.page, form);
      assertEqual(new URL(ctx.page.url()).searchParams.get('type'), type, 'Item type missing from URL');
      const filtered = cards(ctx.page, '/items/');
      const count = await filtered.count();
      assertAtLeast(count, 1, `Item type ${type} returned no cards`);
      const texts = await filtered.evaluateAll((items) => items.map((item) => item.innerText));
      const invalid = texts.filter((text) => !text.includes(typeLabel));
      assertEqual(invalid.length, 0, `${invalid.length} item card(s) did not display localized type "${typeLabel}"`);
      if (typeLabel !== type) {
        const rawLeaks = texts.filter((text) => text.includes(type));
        assertEqual(rawLeaks.length, 0, `${rawLeaks.length} item card(s) still display raw type token ${type}`);
      }
      const href = await filtered.first().getAttribute('href');
      await filtered.first().click();
      await ctx.page.waitForURL(`**${href}`, { timeout: 15000 });
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Item detail H1 is empty');
      ctx.setActual(`Type ${type} returned ${count} cards; ${href} opened with H1 "${heading}".`);
    }
  },
  {
    id: 'EQUIP-002',
    name: 'Equipment Parts selector updates the selected piece without losing the set context',
    suite: 'modules',
    tags: ['regression', 'presentation'],
    severity: 'P1',
    preconditions: 'An equipment detail fixture with a multi-piece set exists.',
    steps: [
      'Open the equipment detail page.',
      'Assert the set effects and at least two Parts are rendered.',
      'Select another Part and assert the selected panel and URL update while set effects remain.'
    ],
    expected: 'Selecting a Part updates the piece information and shareable URL, keeping the set header/effects.',
    async run(ctx) {
      const equipment = ctx.fixtures.equipment;
      assert(equipment, 'No equipment fixture available');
      await ctx.goto(equipment.path);
      const parts = ctx.page.locator('main [data-equip-part]');
      const partCount = await parts.count();
      assertAtLeast(partCount, 2, 'Equipment detail shows fewer than two Parts');
      const setHeader = await ctx.page.locator('main [data-equipment-set-detail] [data-detail-header]').innerText();
      assert(setHeader.includes('★'), 'Set header does not show rarity stars');
      const firstPart = parts.first();
      const firstSelected = await ctx.page.locator('main [data-equip-selected]').innerText();
      const target = parts.nth(1);
      const targetId = await target.getAttribute('data-equip-part');
      await target.click();
      await ctx.page.waitForTimeout(250);
      const secondSelected = await ctx.page.locator('main [data-equip-selected]').innerText();
      assert(secondSelected !== firstSelected, 'Selected piece panel did not change');
      assertEqual(await firstPart.getAttribute('aria-selected'), 'false', 'Previous Part is still aria-selected');
      assert(
        new URL(ctx.page.url()).pathname === `/equipment/${targetId}`,
        `URL was not updated to the selected piece: ${ctx.page.url()}`
      );
      assertEqual(await target.getAttribute('aria-selected'), 'true', 'Selected Part is not marked aria-selected');
      assert((await ctx.page.locator('main [data-equipment-set-detail] [data-detail-header]').innerText()) === setHeader, 'Set header changed after selecting a Part');
      ctx.setActual(`Parts ${partCount}; selected ${firstSelected} -> ${secondSelected}; URL ${new URL(ctx.page.url()).pathname}.`);
    }
  },
  {
    id: 'EQUIP-003',
    name: 'Set-oriented search and filters keep one entry per set with full rarity availability',
    suite: 'modules',
    tags: ['regression', 'presentation'],
    severity: 'P1',
    preconditions: 'Equipment sets with localized names exist.',
    steps: [
      'Open /equipment and record the first set id, name and rarity levels.',
      'Search for that set name and assert exactly one set entry with the same id is shown.',
      'Filter by the first slot and assert no duplicate set entries appear.',
      'Filter by the first rarity and assert the set rarity indicator still lists every available level.'
    ],
    expected: 'Search and filters operate on pieces while the list shows each matching parent set exactly once with its full rarity availability.',
    async run(ctx) {
      await ctx.goto('/equipment');
      const setCards = ctx.page.locator('main [data-equipment-set]');
      assertAtLeast(await setCards.count(), 1, 'No equipment sets rendered');
      const first = setCards.first();
      const setId = await first.getAttribute('data-equipment-set');
      const setName = (await first.locator('h2').innerText()).replace(/\s*★[\s\S]*$/, '').trim();
      assert(setName.length > 0, 'First set has no readable name');
      const rarityBefore = await first.locator('[data-rarity-stars]').first().getAttribute('data-rarity-stars');
      assert(rarityBefore, 'First set has no rarity indicator');

      const form = () => ctx.page.locator('main form[method="GET"]').first();
      await ctx.page.locator('main input[name="q"]').fill(setName);
      await submitForm(ctx.page, form());
      assertEqual(await ctx.page.locator('main [data-equipment-set]').count(), 1, `Search for set name "${setName}" did not return exactly one set`);
      assertEqual(await ctx.page.locator('main [data-equipment-set]').first().getAttribute('data-equipment-set'), setId, 'Search returned a different set');

      await ctx.goto('/equipment');
      const position = await selectFirstNonEmpty(ctx.page, 'main select[name="position"]');
      await submitForm(ctx.page, form());
      const ids = await ctx.page.locator('main [data-equipment-set]').evaluateAll((els) => els.map((el) => el.getAttribute('data-equipment-set')));
      assertAtLeast(ids.length, 1, `Slot filter ${position} returned no sets`);
      assertEqual(new Set(ids).size, ids.length, `Slot filter ${position} produced duplicate set entries: ${ids.join(',')}`);

      await ctx.goto('/equipment');
      const rare = await selectFirstNonEmpty(ctx.page, 'main select[name="rare"]');
      await submitForm(ctx.page, form());
      const target = ctx.page.locator(`main [data-equipment-set="${setId}"]`);
      if (await target.count()) {
        assertEqual(await target.locator('[data-rarity-stars]').first().getAttribute('data-rarity-stars'), rarityBefore, 'Set rarity indicator changed under filtering');
      }
      ctx.setActual(`Set ${setId} "${setName}" found once by name; slot ${position} and rarity ${rare} produced no duplicate sets and kept full rarity.`);
    }
  },
  {
    id: 'ENEMY-001',
    name: 'Enemy rating filter returns matching enemies and detail links work',
    suite: 'modules',
    tags: ['regression'],
    severity: 'P1',
    preconditions: 'Enemy data exposes rating facets.',
    steps: [
      'Open /enemies and assert the first page.',
      'Apply the first rating filter and assert the URL and cards.',
      'Open the first enemy detail page.'
    ],
    expected: 'Enemy filtering returns matching cards and the detail route resolves.',
    async run(ctx) {
      await ctx.goto('/enemies');
      assertAtLeast(await cards(ctx.page, '/enemies/').count(), 1, 'Enemy list rendered no cards');
      const form = ctx.page.locator('main form[method="GET"]').first();
      const rating = await selectFirstNonEmpty(ctx.page, 'main select[name="rating"]');
      await submitForm(ctx.page, form);
      assertEqual(new URL(ctx.page.url()).searchParams.get('rating'), rating, 'Enemy rating missing from URL');
      const filtered = cards(ctx.page, '/enemies/');
      const count = await filtered.count();
      assertAtLeast(count, 1, `Enemy rating ${rating} returned no cards`);
      const href = await filtered.first().getAttribute('href');
      await filtered.first().click();
      await ctx.page.waitForURL(`**${href}`, { timeout: 15000 });
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Enemy detail H1 is empty');
      ctx.setActual(`Rating ${rating} returned ${count} enemies; ${href} opened with H1 "${heading}".`);
    }
  },
  {
    id: 'STORY-001',
    name: 'Story kind filter narrows entries and the story detail page loads',
    suite: 'modules',
    tags: ['regression'],
    severity: 'P1',
    preconditions: 'Story data exposes kind facets.',
    steps: [
      'Open /story and assert the result list.',
      'Apply the first kind filter and assert the URL.',
      'Open the first result and assert the story detail heading.'
    ],
    expected: 'Story filtering returns entries and a story detail route resolves.',
    async run(ctx) {
      await ctx.goto('/story');
      assertAtLeast(await resultLinks(ctx.page).count(), 1, 'Story list rendered no entries');
      const form = ctx.page.locator('main form[method="GET"]').first();
      const kind = await selectFirstNonEmpty(ctx.page, 'main select[name="kind"]');
      await submitForm(ctx.page, form);
      assertEqual(new URL(ctx.page.url()).searchParams.get('kind'), kind, 'Story kind missing from URL');
      const filtered = resultLinks(ctx.page);
      const count = await filtered.count();
      assertAtLeast(count, 1, `Story kind ${kind} returned no entries`);
      const href = await filtered.first().getAttribute('href');
      await filtered.first().click();
      await ctx.page.waitForURL(`**${href}`, { timeout: 15000 });
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Story detail H1 is empty');
      ctx.setActual(`Kind ${kind} returned ${count} entries; ${href} opened with H1 "${heading}".`);
    }
  },
  {
    id: 'DB-001',
    name: 'Database index opens a table, filters rows and exposes the raw JSON endpoint',
    suite: 'modules',
    tags: ['regression'],
    severity: 'P1',
    preconditions: 'The tables index contains non-empty tables.',
    steps: [
      'Open /database and assert the table list.',
      'Open the first table and assert rows and a JSON link.',
      'Filter by a value from the first row and assert matching rows remain.'
    ],
    expected: 'The database browser renders tables, filters rows and links to the read-only JSON endpoint.',
    async run(ctx) {
      await ctx.goto('/database');
      const tableLinks = ctx.page.locator('main a[href^="/database/"]');
      const tableCount = await tableLinks.count();
      assertAtLeast(tableCount, 100, `Database index rendered only ${tableCount} table links`);
      const href = await tableLinks.first().getAttribute('href');
      await tableLinks.first().click();
      await ctx.page.waitForURL(`**${href}`, { timeout: 15000 });
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Database table H1 is empty');
      assertAtLeast(await tableRows(ctx.page).count(), 1, 'Database table rendered no rows');
      const jsonHref = await ctx.page.locator(`main a[href^="/api/raw/"]`).first().getAttribute('href');
      assertIncludes(jsonHref, '/api/raw/', 'Raw JSON link is missing from the table page');
      const firstCell = (await ctx.page.locator('main table.data-table tbody tr').first().locator('td').nth(1).innerText()).trim();
      const filterValue = firstCell.slice(0, 12);
      const form = ctx.page.locator('main form[method="GET"]').first();
      await form.locator('input[name="q"]').fill(filterValue);
      await submitForm(ctx.page, form);
      assertEqual(new URL(ctx.page.url()).searchParams.get('q'), filterValue, 'Database row filter missing from URL');
      assertAtLeast(await tableRows(ctx.page).count(), 1, `Database filter "${filterValue}" returned no rows`);
      ctx.setActual(`Table ${href} rendered rows, JSON ${jsonHref}, and filter "${filterValue}" returned rows.`);
    }
  },
  {
    id: 'DROP-001',
    name: 'Drops state filter renders a stable result state',
    suite: 'modules',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'Drop data exposes state facets.',
    steps: [
      'Open /drops and assert rows and drop detail links.',
      'Apply the first non-empty state filter.',
      'Assert the URL and that rows or an explicit empty state are rendered.'
    ],
    expected: 'Drop filtering applies state to the URL and renders either matching rows or a clear empty state.',
    async run(ctx) {
      await ctx.goto('/drops');
      assertAtLeast(await tableRows(ctx.page).count(), 1, 'Drops page rendered no rows');
      const detailLinks = ctx.page.locator('main table.data-table a[href^="/drops/"]');
      assertAtLeast(await detailLinks.count(), 1, 'Drops table has no detail links');
      const form = ctx.page.locator('main form[method="GET"]').first();
      const state = await selectFirstNonEmpty(ctx.page, 'main select[name="state"]');
      await submitForm(ctx.page, form);
      assertEqual(new URL(ctx.page.url()).searchParams.get('state'), state, 'Drop state missing from URL');
      const rowCount = await tableRows(ctx.page).count();
      const mainText = await ctx.page.locator('#main-content').innerText();
      assert(rowCount > 0 || mainText.trim().length > 30, 'Drop filter produced neither rows nor an empty state');
      ctx.setActual(`state=${state} rendered ${rowCount} row(s) or an explicit empty state.`);
    }
  },
  {
    id: 'RECIPE-001',
    name: 'Recipe and compose tabs render rows and detail links',
    suite: 'modules',
    tags: ['regression'],
    severity: 'P1',
    preconditions: 'Recipe and compose datasets are built.',
    steps: [
      'Open /recipes and assert recipe rows.',
      'Switch to the compose tab and assert compose rows.',
      'Open the first compose recipe link and assert the detail page.'
    ],
    expected: 'Both recipe tabs render data and detail links resolve.',
    async run(ctx) {
      await ctx.goto('/recipes');
      assertAtLeast(await tableRows(ctx.page).count(), 1, 'Recipe tab rendered no rows');
      const composeTab = ctx.page.locator('main a[href="/recipes?tab=compose"]').first();
      await composeTab.click();
      await ctx.page.waitForURL((url) => url.pathname === '/recipes' && url.searchParams.get('tab') === 'compose', {
        timeout: 15000
      });
      await ctx.page.waitForSelector('#main-content');
      assertAtLeast(await tableRows(ctx.page).count(), 1, 'Compose tab rendered no rows');
      const link = ctx.page.locator('main table.data-table a[href^="/recipes/"]').first();
      assert(await link.isVisible(), 'Compose tab has no recipe detail link');
      const href = await link.getAttribute('href');
      await link.click();
      await ctx.page.waitForURL(`**${href}`, { timeout: 15000 });
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Recipe detail H1 is empty');
      ctx.setActual(`Recipe and compose tabs rendered rows; ${href} opened with H1 "${heading}".`);
    }
  },
  {
    id: 'SKILL-001',
    name: 'Skill type filter returns cards and preserves the list',
    suite: 'modules',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'Skill data exposes type facets.',
    steps: [
      'Open /skills and assert cards.',
      'Apply the first non-empty type filter.',
      'Assert the URL and non-empty cards.'
    ],
    expected: 'Skill filtering applies the type query and returns matching cards.',
    async run(ctx) {
      await ctx.goto('/skills');
      assertAtLeast(await cards(ctx.page, '/skills/').count(), 20, 'Skills page rendered too few cards');
      const form = ctx.page.locator('main form[method="GET"]').first();
      const type = await selectFirstNonEmpty(ctx.page, 'main select[name="type"]');
      await submitForm(ctx.page, form);
      assertEqual(new URL(ctx.page.url()).searchParams.get('type'), type, 'Skill type missing from URL');
      const count = await cards(ctx.page, '/skills/').count();
      assertAtLeast(count, 1, `Skill type ${type} returned no cards`);
      ctx.setActual(`Skill type ${type} returned ${count} cards.`);
    }
  },
  {
    id: 'TIDE-001',
    name: 'Tidemark hero filter returns cards and detail navigation works',
    suite: 'modules',
    tags: ['regression'],
    severity: 'P1',
    preconditions: 'Tidemark data exposes hero facets.',
    steps: [
      'Open /tide-scars and assert cards.',
      'Apply the first non-empty hero filter.',
      'Open the first filtered card and assert the detail heading.'
    ],
    expected: 'Tidemark hero filtering returns cards and detail routes resolve.',
    async run(ctx) {
      await ctx.goto('/tide-scars');
      assertAtLeast(await cards(ctx.page, '/tide-scars/').count(), 1, 'Tidemark list rendered no cards');
      const form = ctx.page.locator('main form[method="GET"]').first();
      const hero = await selectFirstNonEmpty(ctx.page, 'main select[name="hero"]');
      await submitForm(ctx.page, form);
      assertEqual(new URL(ctx.page.url()).searchParams.get('hero'), hero, 'Tidemark hero missing from URL');
      const filtered = cards(ctx.page, '/tide-scars/');
      const count = await filtered.count();
      assertAtLeast(count, 1, `Tidemark hero ${hero} returned no cards`);
      const href = await filtered.first().getAttribute('href');
      await filtered.first().click();
      await ctx.page.waitForURL(`**${href}`, { timeout: 15000 });
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Tidemark detail H1 is empty');
      ctx.setActual(`Hero ${hero} returned ${count} cards; ${href} opened with H1 "${heading}".`);
    }
  },
  {
    id: 'BUFF-001',
    name: 'Buff list search finds a known buff and opens its detail page',
    suite: 'modules',
    tags: ['regression'],
    severity: 'P2',
    preconditions: 'At least one buff exists.',
    steps: [
      'Open /buffs and assert all buff links.',
      'Search by the first buff ID and assert the result.',
      'Open the buff detail page.'
    ],
    expected: 'Buff search returns the known buff and its detail page resolves.',
    async run(ctx) {
      const buff = ctx.fixtures.buff;
      assert(buff, 'No buff fixture available');
      await ctx.goto('/buffs');
      const links = ctx.page.locator('main a.panel-flat[href^="/buffs/"]');
      assertAtLeast(await links.count(), 1, 'Buff list rendered no links');
      const form = ctx.page.locator('main form[method="GET"]').first();
      await form.locator('input[name="q"]').fill(String(buff.id));
      await submitForm(ctx.page, form);
      assertEqual(new URL(ctx.page.url()).searchParams.get('q'), String(buff.id), 'Buff query missing from URL');
      const filtered = ctx.page.locator('main a.panel-flat[href^="/buffs/"]');
      assertAtLeast(await filtered.count(), 1, `Buff search ${buff.id} returned no cards`);
      const href = await filtered.first().getAttribute('href');
      await filtered.first().click();
      await ctx.page.waitForURL(`**${href}`, { timeout: 15000 });
      const heading = await mainHeading(ctx.page);
      assert(heading.length > 0, 'Buff detail H1 is empty');
      ctx.setActual(`Buff ${buff.id} was found and ${href} opened with H1 "${heading}".`);
    }
  }
];
