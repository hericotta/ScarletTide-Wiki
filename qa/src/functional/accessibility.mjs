import { assert, assertEqual } from '../lib/assert.mjs';
import { accessibilitySnapshot, mainHeading } from './helpers.mjs';

function pages(fixtures) {
  return [
    { path: '/', label: 'home' },
    { path: '/characters', label: 'characters' },
    { path: '/items', label: 'items' },
    { path: '/story', label: 'story' },
    { path: '/database', label: 'database' },
    ...(fixtures.character ? [{ path: fixtures.character.path, label: 'character-detail' }] : [])
  ];
}

export const accessibilityTests = [
  {
    id: 'A11Y-001',
    name: 'Interactive controls on key pages have accessible names',
    suite: 'accessibility',
    tags: ['regression', 'accessibility'],
    severity: 'P3',
    preconditions: 'Key pages are reachable and rendered at desktop width.',
    steps: [
      'Open home, characters, items, story, database and a character detail page.',
      'Collect visible links, buttons, inputs, selects and ARIA controls with empty accessible names.',
      'Fail with a selector list for every unnamed control.'
    ],
    expected: 'Every visible interactive control on key pages exposes a non-empty accessible name.',
    async run(ctx) {
      const failures = [];
      for (const entry of pages(ctx.fixtures)) {
        await ctx.goto(entry.path);
        const snapshot = await accessibilitySnapshot(ctx.page);
        if (snapshot.unnamed.length) {
          failures.push({ path: entry.path, label: entry.label, unnamed: snapshot.unnamed });
          await ctx.screenshot(`a11y-unnamed-${entry.label}`, false);
        }
      }
      assert(
        failures.length === 0,
        `Unnamed interactive controls found on ${failures.length} page(s): ${JSON.stringify(failures).slice(0, 2000)}`,
        { failures }
      );
      ctx.setActual(`All visible interactive controls had accessible names on ${pages(ctx.fixtures).length} key pages.`);
    }
  },
  {
    id: 'A11Y-002',
    name: 'Key pages have one H1, unique IDs and alt attributes on images',
    suite: 'accessibility',
    tags: ['regression', 'accessibility'],
    severity: 'P3',
    preconditions: 'Key pages are reachable and rendered at desktop width.',
    steps: [
      'Open each key page.',
      'Assert exactly one non-empty H1, no duplicate element IDs and no image missing an alt attribute.',
      'Capture a screenshot for each failing page.'
    ],
    expected: 'Key pages preserve a single clear heading and avoid duplicate IDs or missing image alt attributes.',
    async run(ctx) {
      const failures = [];
      for (const entry of pages(ctx.fixtures)) {
        await ctx.goto(entry.path);
        const snapshot = await accessibilitySnapshot(ctx.page);
        const problems = [];
        if (snapshot.resolvedHeadingCount !== 1) problems.push(`h1Count=${snapshot.resolvedHeadingCount}`);
        if (snapshot.h1Texts.some((text) => !text)) problems.push('empty H1 text');
        if (snapshot.duplicateIds.length) problems.push(`duplicateIds=${snapshot.duplicateIds.join(',')}`);
        if (snapshot.missingAlt.length) problems.push(`missingAlt=${snapshot.missingAlt.length}`);
        if (problems.length) {
          failures.push({ path: entry.path, label: entry.label, problems });
          await ctx.screenshot(`a11y-structure-${entry.label}`, false);
        }
      }
      assert(failures.length === 0, `Accessibility structure issues: ${JSON.stringify(failures).slice(0, 2000)}`, {
        failures
      });
      ctx.setActual(`Key pages had one H1, unique IDs and image alt attributes on ${pages(ctx.fixtures).length} routes.`);
    }
  },
  {
    id: 'A11Y-003',
    name: 'Key pages do not obscure interactive controls at their clickable center',
    suite: 'accessibility',
    tags: ['regression', 'accessibility'],
    severity: 'P3',
    preconditions: 'Key pages are reachable and rendered at desktop width.',
    steps: [
      'Open each key page.',
      'For visible interactive elements inside the viewport, check elementFromPoint at the center.',
      'Report controls covered by unrelated elements.'
    ],
    expected: 'Visible controls are not covered by unrelated overlays at their clickable center.',
    async run(ctx) {
      const failures = [];
      for (const entry of pages(ctx.fixtures).slice(0, 5)) {
        await ctx.goto(entry.path);
        const snapshot = await accessibilitySnapshot(ctx.page);
        if (snapshot.obscured.length) {
          failures.push({ path: entry.path, label: entry.label, obscured: snapshot.obscured });
          await ctx.screenshot(`a11y-obscured-${entry.label}`, false);
        }
      }
      assert(failures.length === 0, `Obscured controls: ${JSON.stringify(failures).slice(0, 2000)}`, { failures });
      ctx.setActual('No visible interactive controls were obscured by unrelated elements on key pages.');
    }
  }
];
