import { navigationTests } from './functional/navigation.mjs';
import { searchTests } from './functional/search.mjs';
import { listTests } from './functional/lists.mjs';
import { detailTests } from './functional/details.mjs';
import { responsiveTests } from './functional/responsive.mjs';
import { localeTests } from './functional/locale.mjs';
import { apiTests, adminTests } from './functional/api.mjs';
import { accessibilityTests } from './functional/accessibility.mjs';
import { performanceTests } from './functional/performance.mjs';
import { presentationTests } from './functional/presentation.mjs';
import { visualTests } from './visual/visual.mjs';

const withDefaults = (test) => ({
  viewport: 'desktop',
  tags: [],
  retryable: true,
  severity: 'P2',
  ...test
});

export const allTests = [
  ...navigationTests,
  ...searchTests,
  ...listTests,
  ...detailTests,
  ...responsiveTests,
  ...localeTests,
  ...apiTests,
  ...adminTests,
  ...accessibilityTests,
  ...performanceTests,
  ...presentationTests,
  ...visualTests
].map(withDefaults);

export const SUITES = ['navigation', 'search', 'modules', 'details', 'responsive', 'i18n', 'api', 'admin', 'accessibility', 'performance', 'presentation', 'visual'];
export const FUNCTIONAL_SUITES = ['navigation', 'search', 'modules', 'details', 'responsive', 'i18n', 'accessibility', 'performance', 'presentation'];

export function selectTests({ suite = 'all', ids = [], tags = [] } = {}) {
  let selected = [...allTests];
  if (ids.length) {
    const wanted = new Set(ids.map((id) => id.toUpperCase()));
    selected = selected.filter((test) => wanted.has(test.id.toUpperCase()));
  } else if (suite === 'functional') {
    selected = selected.filter((test) => FUNCTIONAL_SUITES.includes(test.suite));
  } else if (suite === 'regression') {
    selected = selected.filter((test) => test.tags.includes('regression'));
  } else if (suite !== 'all') {
    selected = selected.filter((test) => test.suite === suite);
  }
  if (tags.length) {
    const wanted = new Set(tags.map((tag) => tag.toLowerCase()));
    selected = selected.filter((test) => test.tags.some((tag) => wanted.has(tag.toLowerCase())));
  }
  // Visual baselines are renderer/platform specific. They run explicitly with
  // --suite=visual instead of polluting the cross-platform "all" suite.
  if (suite === 'all' && !ids.length && !tags.length) {
    selected = selected.filter((test) => test.suite !== 'visual');
  }
  return selected;
}

export function testCatalog() {
  return allTests.map((test) => ({
    id: test.id,
    name: test.name,
    suite: test.suite,
    viewport: test.viewport,
    tags: test.tags,
    severity: test.severity,
    preconditions: test.preconditions,
    steps: test.steps,
    expected: test.expected
  }));
}
