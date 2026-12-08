/**
 * Self-contained DOM audit executed inside Chromium via page.evaluate().
 * Keep every helper inside this function: Playwright serializes the function
 * source, so imported helpers are not available in the browser context.
 */
export function auditPage() {
  const selectorFor = (element) => {
    if (!element || element.nodeType !== 1) return '';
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

  const visible = (element) => {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    const closedDetails = element.closest('details:not([open])');
    if (closedDetails && !element.closest('summary')) return false;
    return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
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

  const allLinks = [...document.querySelectorAll('a[href]')];
  const internal = allLinks
    .map((anchor) => {
      try {
        const url = new URL(anchor.href, location.href);
        if (url.origin !== location.origin) return null;
        return { href: `${url.pathname}${url.search}`, text: (anchor.textContent || '').trim().slice(0, 120) };
      } catch {
        return null;
      }
    })
    .filter(Boolean);
  const external = allLinks.filter((anchor) => {
    try {
      return new URL(anchor.href, location.href).origin !== location.origin;
    } catch {
      return false;
    }
  }).length;

  const interactive = [
    ...document.querySelectorAll(
      'a[href], button, input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="menuitem"]'
    )
  ].filter((element) => visible(element) && !element.closest('[aria-hidden="true"]') && !element.closest('[inert]'));

  const unnamed = [];
  for (const element of interactive) {
    if (!accessibleName(element)) {
      unnamed.push({
        tag: element.tagName.toLowerCase(),
        type: element.getAttribute('type'),
        selector: selectorFor(element)
      });
      if (unnamed.length >= 30) break;
    }
  }

  const brokenImages = [...document.images]
    .filter((image) => image.complete && image.naturalWidth === 0)
    .map((image) => ({
      src: image.currentSrc || image.src,
      alt: image.alt,
      selector: selectorFor(image)
    }))
    .slice(0, 20);

  const missingAlt = [...document.images]
    .filter((image) => !image.hasAttribute('alt'))
    .map((image) => ({ src: image.currentSrc || image.src, selector: selectorFor(image) }))
    .slice(0, 20);

  const ids = [...document.querySelectorAll('[id]')].map((element) => element.id);
  const duplicateIds = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))].slice(0, 20);

  const overflowOffenders = [];
  for (const element of document.querySelectorAll('body *')) {
    if (overflowOffenders.length >= 12) break;
    if (element.closest('.table-wrap, pre, [class*="overflow-x-auto"], [class*="overflow-auto"]')) continue;
    if (['SVG', 'PATH', 'CIRCLE', 'RECT', 'LINE', 'POLYGON', 'DEFS', 'LINEARGRADIENT', 'STOP'].includes(element.tagName)) continue;
    if (!visible(element)) continue;
    const rect = element.getBoundingClientRect();
    if (rect.right > window.innerWidth + 4 && rect.width > 8) {
      overflowOffenders.push({
        selector: selectorFor(element),
        left: Math.round(rect.left),
        right: Math.round(rect.right),
        width: Math.round(rect.width)
      });
    }
  }

  const obscured = [];
  for (const element of interactive) {
    if (obscured.length >= 20) break;
    const rect = element.getBoundingClientRect();
    if (rect.top < 0 || rect.left < 0 || rect.bottom > window.innerHeight || rect.right > window.innerWidth) continue;
    if (getComputedStyle(element).pointerEvents === 'none') continue;
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    if (!hit || hit === element || element.contains(hit) || hit.contains(element)) continue;
    if (hit === document.documentElement || hit === document.body) continue;
    if (hit.closest('[aria-hidden="true"]') || hit.closest('[inert]')) continue;
    obscured.push({
      tag: element.tagName.toLowerCase(),
      selector: selectorFor(element),
      coveredBy: selectorFor(hit)
    });
  }

  const h1Texts = [...document.querySelectorAll('h1')].map((heading) => (heading.textContent || '').trim());
  const h2Count = document.querySelectorAll('h2').length;

  return {
    title: document.title,
    lang: document.documentElement.lang,
    h1Count: h1Texts.length,
    h1Texts,
    h2Count,
    mainPresent: Boolean(document.querySelector('#main-content')),
    mainTextLength: document.querySelector('#main-content')?.innerText?.length ?? 0,
    skipLinkPresent: Boolean(document.querySelector('a[href="#main-content"]')),
    links: {
      total: allLinks.length,
      internal: internal.length,
      external,
      sample: internal.slice(0, 30)
    },
    counts: {
      buttons: document.querySelectorAll('button').length,
      inputs: document.querySelectorAll('input:not([type="hidden"])').length,
      selects: document.querySelectorAll('select').length,
      textareas: document.querySelectorAll('textarea').length,
      forms: document.querySelectorAll('form').length,
      images: document.images.length,
      tables: document.querySelectorAll('table').length,
      details: document.querySelectorAll('details').length,
      navs: document.querySelectorAll('nav').length,
      tablists: document.querySelectorAll('[role="tablist"]').length,
      dialogs: document.querySelectorAll('[role="dialog"]').length,
      menus: document.querySelectorAll('[role="menu"]').length
    },
    interactiveCount: interactive.length,
    unnamed,
    missingAlt,
    brokenImages,
    duplicateIds,
    overflow: {
      innerWidth: window.innerWidth,
      documentScrollWidth: document.documentElement.scrollWidth,
      rootOverflow: document.documentElement.scrollWidth > window.innerWidth + 2,
      offenders: overflowOffenders
    },
    obscured
  };
}
