import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';
import { assert } from '../lib/assert.mjs';
import { config } from '../../config/qa.config.mjs';

const VIEWPORTS = ['mobile-360', 'mobile', 'tablet', 'desktop-1366', 'desktop'];
const PAGES = [
  { id: 'home', path: '/' },
  { id: 'characters', path: '/characters' },
  { id: 'equipment-list', path: '/equipment' },
  { id: 'equipment-detail', path: '/equipment/601016' },
  { id: 'story-detail', path: '/story/avg-1' },
  { id: 'tidemark-detail', path: '/tide-scars/300101' }
];

const platformKey = process.env.QA_VISUAL_PLATFORM || (process.platform === 'android' ? 'termux' : process.platform);
const baselineRoot = path.join(config.qaRoot, 'baselines', 'visual', platformKey);

function baselinePath(pageId, viewport) {
  return path.join(baselineRoot, `${pageId}-${viewport}.png`);
}

function comparePng(baselineBuffer, currentBuffer, label) {
  const baseline = PNG.sync.read(baselineBuffer);
  const current = PNG.sync.read(currentBuffer);
  assert(
    baseline.width === current.width && baseline.height === current.height,
    `${label} screenshot dimensions changed: ${baseline.width}x${baseline.height} → ${current.width}x${current.height}`
  );
  const diff = new PNG({ width: baseline.width, height: baseline.height });
  const mismatched = pixelmatch(baseline.data, current.data, diff.data, baseline.width, baseline.height, {
    threshold: 0.12,
    includeAA: false
  });
  return {
    width: baseline.width,
    height: baseline.height,
    mismatched,
    ratio: mismatched / (baseline.width * baseline.height)
  };
}

async function settle(page) {
  await page.evaluate(async () => {
    if (document.fonts?.ready) await document.fonts.ready;
    // Off-screen lazy images may never load; bound the wait so screenshots
    // are not blocked forever by a legitimate pending state.
    await Promise.race([
      Promise.all(
        [...document.images]
          .filter((image) => !image.complete)
          .map(
            (image) =>
              new Promise((resolve) => {
                image.addEventListener('load', resolve, { once: true });
                image.addEventListener('error', resolve, { once: true });
              })
          )
      ),
      new Promise((resolve) => setTimeout(resolve, 15000))
    ]);
  });
  await page.waitForTimeout(250);
}

export const visualTests = VIEWPORTS.flatMap((viewport) =>
  PAGES.map((page) => ({
    id: `VIS-${page.id.toUpperCase()}-${viewport.toUpperCase()}`,
    name: `Visual baseline: ${page.path} at ${viewport}`,
    suite: 'visual',
    viewport,
    tags: ['visual', 'regression'],
    severity: 'P2',
    preconditions: 'A local staging server and a Chromium browser are available.',
    steps: [
      `Open ${page.path} at ${viewport}.`,
      'Wait for fonts and images.',
      'Capture a full-page screenshot and compare it with the approved baseline.'
    ],
    expected: 'The page renders without a significant visual difference from the approved baseline.',
    async run(ctx) {
      await ctx.goto(page.path, { settleMs: 800 });
      await settle(ctx.page);
      const current = await ctx.page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' });
      const file = baselinePath(page.id, viewport);
      const update = process.env.QA_VISUAL_UPDATE === '1';

      if (!fs.existsSync(file)) {
        if (update) {
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, current);
          ctx.note('Baseline written', file);
          ctx.setActual(`Approved baseline created for ${page.path} at ${viewport}.`);
          return;
        }
        assert(false, `Visual baseline is missing: ${file}. Run with QA_VISUAL_UPDATE=1 to approve it.`);
      }

      const baseline = fs.readFileSync(file);
      if (update) {
        fs.writeFileSync(file, current);
        ctx.note('Baseline updated', file);
        ctx.setActual(`Approved baseline updated for ${page.path} at ${viewport}.`);
        return;
      }

      const diff = comparePng(baseline, current, `${page.path} ${viewport}`);
      assert(
        diff.ratio <= 0.01,
        `${page.path} at ${viewport} differs from the approved baseline: ${(diff.ratio * 100).toFixed(2)}% pixels (${diff.mismatched}/${diff.width * diff.height})`
      );
      ctx.setActual(
        `${page.path} at ${viewport}: ${diff.width}x${diff.height}, ${(diff.ratio * 100).toFixed(3)}% pixel difference.`
      );
    }
  }))
);
