import { assert, assertEqual } from '../lib/assert.mjs';

export function cards(page, prefix) {
  return page.locator(`main a.zr-card[href^="${prefix}"]`);
}

export function resultLinks(page) {
  return page.locator('main a.panel-flat[href]');
}

export async function submitForm(page, form) {
  const before = page.url();
  const submit = form.locator('button[type="submit"]').first();
  await submit.click();
  await page
    .waitForURL((url) => url.toString() !== before, { timeout: 15000 })
    .catch(() => {});
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  await page.waitForSelector('#main-content', { timeout: 15000 });
  await page.waitForTimeout(350);
}

export async function selectFirstNonEmpty(page, selector) {
  const select = page.locator(selector);
  const values = await select
    .locator('option')
    .evaluateAll((options) => options.map((option) => option.value).filter(Boolean));
  assert(values.length > 0, `No non-empty options found for ${selector}`);
  await select.selectOption(values[0]);
  return values[0];
}

export async function mainHeading(page) {
  const heading = page.locator('main h1').first();
  await heading.waitFor({ state: 'visible', timeout: 15000 });
  return (await heading.textContent())?.trim() ?? '';
}

export async function setRange(page, selector, value) {
  const expected = String(value);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await page.locator(selector).evaluate((element, nextValue) => {
      element.value = String(nextValue);
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    }, value);
    await page.waitForTimeout(250);
    // A range control can be visible before Svelte hydration is complete.
    // Retry until the bound chip reflects the value instead of racing hydration.
    if ((await rangeChipText(page, selector)) === expected) return;
  }
}

export async function rangeChipText(page, selector) {
  return (
    await page
      .locator(selector)
      .locator('xpath=..')
      .locator('span.chip')
      .first()
      .textContent()
  )?.trim() ?? '';
}

export async function overflowSnapshot(page) {
  return page.evaluate(() => ({
    innerWidth: window.innerWidth,
    documentScrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth
  }));
}

export async function assertNoRootOverflow(page, label) {
  const snapshot = await overflowSnapshot(page);
  assert(
    snapshot.documentScrollWidth <= snapshot.innerWidth + 2,
    `${label} has horizontal overflow at ${snapshot.innerWidth}px: documentWidth=${snapshot.documentScrollWidth}`,
    snapshot
  );
  return snapshot;
}

export async function brokenVisibleImages(page) {
  return page.evaluate(() => {
    const viewportHeight = window.innerHeight;
    return [...document.images]
      .filter((image) => {
        const rect = image.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.top < viewportHeight * 1.5 && rect.bottom > -viewportHeight;
      })
      .filter((image) => image.complete && image.naturalWidth === 0)
      .map((image) => ({
        src: image.currentSrc || image.src,
        alt: image.alt,
        width: image.width,
        height: image.height
      }))
      .slice(0, 20);
  });
}

export async function accessibilitySnapshot(page) {
  return page.evaluate(() => {
    const visible = (element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
    };

    const selectorFor = (element) => {
      if (element.id) return `#${CSS.escape(element.id)}`;
      const parts = [];
      let node = element;
      while (node && node.nodeType === 1 && parts.length < 4) {
        let part = node.tagName.toLowerCase();
        if (typeof node.className === 'string' && node.className.trim()) {
          const classes = node.className.trim().split(/\s+/).filter(Boolean).slice(0, 2);
          if (classes.length) part += `.${classes.map((value) => CSS.escape(value)).join('.')}`;
        }
        parts.unshift(part);
        node = node.parentElement;
      }
      return parts.join(' > ');
    };

    const accessibleName = (element) => {
      const aria = element.getAttribute('aria-label');
      if (aria?.trim()) return aria.trim();
      const labelledBy = element.getAttribute('aria-labelledby');
      if (labelledBy) {
        const text = labelledBy
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? '')
          .join(' ')
          .trim();
        if (text) return text;
      }
      if (element.labels && element.labels.length) {
        const text = [...element.labels].map((label) => label.textContent ?? '').join(' ').trim();
        if (text) return text;
      }
      const title = element.getAttribute('title');
      if (title?.trim()) return title.trim();
      const alt = element.getAttribute('alt');
      if (alt?.trim()) return alt.trim();
      if (element.tagName === 'INPUT') {
        const type = (element.getAttribute('type') || 'text').toLowerCase();
        if (type === 'hidden') return 'hidden';
        if (['submit', 'button', 'reset'].includes(type)) {
          const value = element.getAttribute('value');
          if (value?.trim()) return value.trim();
        }
        const placeholder = element.getAttribute('placeholder');
        if (placeholder?.trim()) return placeholder.trim();
      }
      return (element.innerText || element.textContent || '').trim();
    };

    const interactive = [
      ...document.querySelectorAll(
        'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="menuitem"]'
      )
    ].filter((element) => visible(element) && !element.closest('[aria-hidden="true"]'));

    const unnamed = [];
    for (const element of interactive) {
      if (!accessibleName(element)) {
        unnamed.push({
          tag: element.tagName.toLowerCase(),
          type: element.getAttribute('type'),
          id: element.id || null,
          className: typeof element.className === 'string' ? element.className : '',
          selector: selectorFor(element)
        });
        if (unnamed.length >= 30) break;
      }
    }

    const missingAlt = [...document.images]
      .filter((image) => !image.hasAttribute('alt'))
      .map((image) => ({ src: image.currentSrc || image.src, selector: selectorFor(image) }))
      .slice(0, 30);

    const resolvedHeadingCount = document.querySelectorAll('h1').length;
    const h1Texts = [...document.querySelectorAll('h1')].map((heading) => heading.textContent?.trim() ?? '');

    const ids = [...document.querySelectorAll('[id]')].map((element) => element.id);
    const duplicateIds = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))].slice(0, 30);

    const obscured = [];
    for (const element of interactive) {
      if (obscured.length >= 20) break;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.top < 0 || rect.left < 0 || rect.bottom > innerHeight || rect.right > innerWidth) continue;
      if (getComputedStyle(element).pointerEvents === 'none') continue;
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      if (!hit || hit === element || element.contains(hit)) continue;
      if (hit === document.documentElement || hit === document.body) continue;
      if (hit.closest('[aria-hidden="true"]')) continue;
      obscured.push({
        tag: element.tagName.toLowerCase(),
        selector: selectorFor(element),
        coveredBy: selectorFor(hit)
      });
    }

    return {
      unnamed,
      missingAlt,
      resolvedHeadingCount,
      h1Texts,
      duplicateIds,
      obscured,
      interactiveCount: interactive.length
    };
  });
}

/**
 * Exercises the dynamic/still splash toggle: it must exist only when both
 * forms are present, switch the served source instantly, keep the rendered
 * box stable and persist the choice.
 */
export async function exerciseSplashToggle(page) {
  const figure = page.locator('figure[data-splash-mode]').first();
  const toggle = page.locator('[data-splash-toggle]').first();
  assertEqual(await toggle.count(), 1, 'Splash mode toggle is missing where both art forms exist');
  const image = figure.locator('img').first();
  const snapshot = async () => ({
    mode: await figure.getAttribute('data-splash-mode'),
    src: await image.getAttribute('src'),
    pressed: await toggle.getAttribute('aria-pressed'),
    box: await image.boundingBox()
  });
  const before = await snapshot();
  await toggle.click();
  await page.waitForTimeout(200);
  const after = await snapshot();
  assert(before.mode !== after.mode, `Splash mode did not change from ${before.mode}`);
  assert(before.src !== after.src, 'Splash image source did not change');
  assertEqual(
    Math.round(after.box?.width ?? 0),
    Math.round(before.box?.width ?? 0),
    'Splash toggle shifted the layout horizontally'
  );
  assertEqual(
    Math.round(after.box?.height ?? 0),
    Math.round(before.box?.height ?? 0),
    'Splash toggle shifted the layout vertically'
  );
  assertEqual(
    await page.evaluate(() => localStorage.getItem('st-splash-mode')),
    after.mode,
    'Splash mode preference was not persisted'
  );
  await toggle.click();
  await page.waitForTimeout(200);
  const back = await snapshot();
  assertEqual(back.mode, before.mode, 'Splash mode did not toggle back');
  return { initial: before.mode, toggled: after.mode };
}
