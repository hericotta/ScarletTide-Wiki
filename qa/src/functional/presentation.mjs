import { assert, assertAtLeast, assertEqual, assertIncludes, assertNotIncludes } from '../lib/assert.mjs';

async function birthdayText(page) {
  return page.evaluate(() => {
    const dt = [...document.querySelectorAll('#main-content dt')].find((el) =>
      /birthday|sinh nhật/i.test(el.textContent ?? '')
    );
    return dt?.nextElementSibling?.textContent?.trim() ?? '';
  });
}

export const presentationTests = [
  {
    id: 'PRES-001',
    name: 'Equipment position filter shows localized slot names with raw values preserved',
    suite: 'presentation',
    tags: ['regression', 'presentation', 'i18n'],
    severity: 'P1',
    preconditions: 'Equipment data includes positions 8-13.',
    steps: [
      'Open /equipment.',
      'Read the position select options.',
      'Assert option labels are localized slot names (never bare numbers) and values remain 8-13.'
    ],
    expected: 'Position options display verified slot names (e.g. Headwear) while submitting the raw position id.',
    async run(ctx) {
      await ctx.goto('/equipment');
      const options = await ctx.page.locator('select[name="position"] option').evaluateAll((els) =>
        els.map((el) => ({ value: el.value, text: (el.textContent ?? '').trim() }))
      );
      assertAtLeast(options.length, 2, 'Position filter has too few options');
      for (const option of options) {
        assert(option.text.length > 0, `Position option ${option.value} has empty label`);
        assert(!/^\d+$/.test(option.text), `Position option ${option.value} shows raw number "${option.text}"`);
      }
      const headwear = options.find((option) => option.value === '8');
      assert(headwear, 'Position value 8 missing from filter');
      assertIncludes(headwear.text, 'Headwear', 'Position 8 label is not the verified Headwear name');
      ctx.setActual(`Position options: ${options.map((o) => `${o.value}=${o.text}`).join(', ')}.`);
    }
  },
  {
    id: 'PRES-002',
    name: 'Equipment detail renders suit attributes semantically without raw JSON',
    suite: 'presentation',
    tags: ['regression', 'presentation'],
    severity: 'P1',
    preconditions: 'Equipment 601016 has a suit with attr2/attr4 bonuses.',
    steps: [
      'Open /equipment/601016.',
      'Assert the page contains no raw JSON attribute dump.',
      'Assert suit bonuses render as localized attribute label + converted percent value.'
    ],
    expected: 'Suit bonuses show e.g. CRIT DMG 40% (400 permille converted), never [{"Type":…}] JSON.',
    async run(ctx) {
      await ctx.goto('/equipment/601016');
      const text = await ctx.page.locator('#main-content').innerText();
      assertNotIncludes(text, '"Type"', 'Equipment detail leaks raw suit JSON');
      assertNotIncludes(text, '"Val"', 'Equipment detail leaks raw suit values');
      assertIncludes(text, 'CRIT DMG', 'Suit bonus attribute name missing');
      assertIncludes(text, '40%', 'Suit CRIT DMG permille was not converted to 40%');
      assertIncludes(text, 'Headwear', 'Position chip does not show the verified slot name');
      ctx.setActual('Suit bonuses render as named attributes with converted values; no raw JSON present.');
    }
  },
  {
    id: 'PRES-003',
    name: 'Skill and talent rates display percent without the permille symbol',
    suite: 'presentation',
    tags: ['regression', 'presentation'],
    severity: 'P1',
    preconditions: 'Character 3001 has skills/talents with permille rates.',
    steps: [
      'Open /characters/3001#skills to activate the skills tab panel.',
      'Assert the rendered main content contains no ‰ character.',
      'Assert percent-formatted rates are present.'
    ],
    expected: 'Permille rates are converted to % (value/10) and the ‰ symbol never reaches the UI.',
    async run(ctx) {
      await ctx.goto('/characters/3001#skills');
      await ctx.page.locator('[data-skill-panel], [role="tabpanel"]').first().waitFor({ state: 'attached', timeout: 15000 });
      const text = await ctx.page.locator('#main-content').innerText();
      assertNotIncludes(text, '‰', 'Character detail still displays the permille symbol');
      assert(/%/.test(text), 'Character detail shows no percent-formatted rate');
      ctx.setActual('Character detail renders rates as percent with no permille symbol.');
    }
  },
  {
    id: 'PRES-004',
    name: 'Birthday formats month/day according to the active locale',
    suite: 'presentation',
    tags: ['regression', 'presentation', 'i18n'],
    severity: 'P2',
    preconditions: 'Character 3001 has raw birthday 12.7 (month 12, day 7).',
    steps: [
      'Open /characters/3001 in English and read the birthday value.',
      'Switch to Vietnamese and read it again.',
      'Assert en shows 12/7 and vi shows 7/12.'
    ],
    expected: 'The same raw month/day renders locale-ordered without inventing a year.',
    async run(ctx) {
      await ctx.goto('/characters/3001');
      const en = await birthdayText(ctx.page);
      assertEqual(en, 'December 7', `English birthday should be December 7, got "${en}"`);
      await ctx.goto('/api/locale/vi?redirect=/characters/3001');
      const vi = await birthdayText(ctx.page);
      assertEqual(vi, '7 tháng 12', `Vietnamese birthday should be 7 tháng 12, got "${vi}"`);
      ctx.setActual(`Birthday rendered as ${en} (en) and ${vi} (vi) from raw 12.7.`);
    }
  },
  {
    id: 'PRES-005',
    name: 'Story list does not expose internal source comments',
    suite: 'presentation',
    tags: ['regression', 'presentation', 'security'],
    severity: 'P1',
    preconditions: 'Story entries carry internal comment notes in normalized data.',
    steps: [
      'Open /story.',
      'Assert internal comment markers are absent from the rendered list.'
    ],
    expected: 'Internal dev comments (e.g. affection-fix notes) are not rendered on the public story list.',
    async run(ctx) {
      await ctx.goto('/story');
      const text = await ctx.page.locator('#main-content').innerText();
      assertNotIncludes(text, 'affection-fix', 'Story list exposes an internal source comment');
      assertNotIncludes(text, 'StringCn key', 'Story list exposes an internal source comment');
      ctx.setActual('Story list renders without internal comment notes.');
    }
  },
  {
    id: 'PRES-006',
    name: 'Enemy detail uses semantic attribute and element labels',
    suite: 'presentation',
    tags: ['regression', 'presentation'],
    severity: 'P1',
    preconditions: 'Enemy 1001 detail is available.',
    steps: [
      'Open /enemies/1001.',
      'Assert no raw field labels (AttrHp, HpRate) or bare element numbers appear.',
      'Assert the unverified-element fallback chip is shown instead of an invented element name.'
    ],
    expected: 'Technical field names are replaced by localized attribute labels; unverified enums use explicit fallbacks.',
    async run(ctx) {
      await ctx.goto('/enemies/1001');
      const text = await ctx.page.locator('#main-content').innerText();
      assertNotIncludes(text, 'AttrHp', 'Enemy detail still shows raw AttrHp label');
      assertNotIncludes(text, 'HpRate', 'Enemy detail still shows raw HpRate label');
      assertIncludes(text, 'Rating:', 'Enemy rating chip is not localized');
      assertIncludes(text, 'Unverified element', 'Enemy element fallback chip missing');
      ctx.setActual('Enemy detail uses localized labels and explicit unverified-element fallback.');
    }
  },
  {
    id: 'PRES-007',
    name: 'Skill type renders as a localized category, not the raw enum token',
    suite: 'presentation',
    tags: ['regression', 'presentation'],
    severity: 'P2',
    preconditions: 'Skill 1 has type SkillTypeAttack.',
    steps: [
      'Open /skills/1.',
      'Assert the raw SkillTypeAttack token is absent and the localized category is present.'
    ],
    expected: 'Skill detail shows "Attack skill" instead of the internal SkillTypeAttack enum.',
    async run(ctx) {
      await ctx.goto('/skills/1');
      const text = await ctx.page.locator('#main-content').innerText();
      assertNotIncludes(text, 'SkillTypeAttack', 'Skill detail leaks the raw type enum');
      assertIncludes(text, 'Attack skill', 'Skill detail does not show the localized type category');
      ctx.setActual('Skill detail renders the localized skill-type category.');
    }
  },
  {
    id: 'PRES-008',
    name: 'Item type filter labels are localized while values stay raw',
    suite: 'presentation',
    tags: ['regression', 'presentation', 'i18n'],
    severity: 'P2',
    preconditions: 'Item DB types include Material and EquipName.',
    steps: [
      'Open /items.',
      'Read the type select options.',
      'Assert visible labels are localized category names, not raw tokens.'
    ],
    expected: 'Item type options show localized names (e.g. Material) while submitting raw type values.',
    async run(ctx) {
      await ctx.goto('/items');
      const options = await ctx.page.locator('select[name="type"] option').evaluateAll((els) =>
        els.map((el) => ({ value: el.value, text: (el.textContent ?? '').trim() }))
      );
      assertAtLeast(options.length, 2, 'Item type filter has too few options');
      const material = options.find((option) => option.value === 'Material');
      assert(material, 'Raw type value Material missing from filter');
      assertIncludes(material.text, 'Material', 'Material option label is not localized');
      const equip = options.find((option) => option.value === 'EquipName');
      assert(equip, 'Raw type value EquipName missing from filter');
      assertNotIncludes(equip.text, 'EquipName', 'Item type option shows the raw EquipName token');
      ctx.setActual(`Item type options localized; values preserved (${options.length} options).`);
    }
  },
  {
    id: 'PRES-009',
    name: 'Skills list renders localized summaries and type labels without object artifacts',
    suite: 'presentation',
    tags: ['regression', 'presentation', 'i18n'],
    severity: 'P1',
    preconditions: 'Skills list data is available with localized descriptions.',
    steps: [
      'Open /skills and inspect the first cards.',
      'Assert no "[object Object]" artifact appears in card text.',
      'Assert the type filter options show localized labels while values stay raw tokens.'
    ],
    expected: 'Skill cards show localized description text (never [object Object]) and the type dropdown shows localized categories.',
    async run(ctx) {
      await ctx.goto('/skills');
      const text = await ctx.page.locator('#main-content').innerText();
      assertNotIncludes(text, '[object Object]', 'Skills list renders an object artifact as summary text');
      const option = ctx.page.locator('select[name="type"] option[value="SkillTypeAttack"]');
      assert((await option.count()) >= 1, 'SkillTypeAttack filter value missing');
      assertIncludes((await option.first().textContent()) ?? '', 'Attack skill', 'Skills type dropdown shows the raw enum token');
      ctx.setActual('Skills cards render localized summaries; type dropdown localized with raw values preserved.');
    }
  },
  {
    id: 'PRES-010',
    name: 'Search results localize type tokens in subtitles',
    suite: 'presentation',
    tags: ['regression', 'presentation'],
    severity: 'P1',
    preconditions: 'Search index contains skill entries with SkillType subtitles.',
    steps: [
      'Open /search?q=Rydon.',
      'Assert result subtitles contain no raw SkillType tokens.',
      'Assert the localized skill category appears instead.'
    ],
    expected: 'Search subtitles show localized type labels (e.g. Attack skill) via the presentation resolver.',
    async run(ctx) {
      await ctx.goto('/search?q=Rydon');
      const text = await ctx.page.locator('#main-content').innerText();
      assertNotIncludes(text, 'SkillTypeAttack', 'Search results expose the raw SkillTypeAttack token');
      assertNotIncludes(text, 'SkillTypeHeal', 'Search results expose the raw SkillTypeHeal token');
      assertIncludes(text, 'Attack skill', 'Search results do not show the localized skill category');
      ctx.setActual('Search subtitles render localized type categories without raw tokens.');
    }
  },
  {
    id: 'PRES-011',
    name: 'Buffs list cards do not expose DataName identifiers',
    suite: 'presentation',
    tags: ['regression', 'presentation'],
    severity: 'P2',
    preconditions: 'Buffs list data is available.',
    steps: [
      'Open /buffs.',
      'Collect card paragraph texts.',
      'Assert no paragraph is a bare DataName-style identifier and no "Buff #" fallback appears.'
    ],
    expected: 'Buff cards show names/descriptions only; internal identifiers stay in raw inspection views.',
    async run(ctx) {
      await ctx.goto('/buffs');
      const text = await ctx.page.locator('#main-content').innerText();
      assertNotIncludes(text, 'Buff #', 'Buffs list exposes an internal-id fallback title');
      const identifiers = await ctx.page
        .locator('main p')
        .evaluateAll((els) =>
          els.map((el) => (el.textContent ?? '').trim()).filter((t) => /^[A-Za-z][A-Za-z0-9]*_[A-Za-z0-9_]+$/.test(t))
        );
      assertEqual(identifiers.length, 0, `Buffs cards expose DataName identifiers: ${identifiers.slice(0, 3).join(', ')}`);
      ctx.setActual('Buffs cards render without DataName identifiers or id fallbacks.');
    }
  },
  {
    id: 'PRES-012',
    name: 'Database page is labelled as advanced raw inspection and keeps raw tables accessible',
    suite: 'presentation',
    tags: ['regression', 'presentation'],
    severity: 'P2',
    preconditions: 'Database browser data is available.',
    steps: [
      'Open /database.',
      'Assert the raw-inspection notice is present.',
      'Assert raw table links remain available (inspector preserved, not hidden).'
    ],
    expected: 'The database browser is explicitly labelled as verbatim raw inspection while table access remains intact.',
    async run(ctx) {
      await ctx.goto('/database');
      const text = await ctx.page.locator('#main-content').innerText();
      assertIncludes(text, 'Rendered verbatim', 'Database page does not show the raw-inspection notice');
      assertAtLeast(await ctx.page.locator('main a[href^="/database/"]').count(), 1, 'Database raw table links missing');
      ctx.setActual('Database browser shows the verbatim raw-inspection notice with table links preserved.');
    }
  }
];
