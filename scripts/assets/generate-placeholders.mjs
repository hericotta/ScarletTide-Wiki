#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

import { ROOT } from './lib.mjs';

const OUT = path.join(ROOT, 'static', 'placeholders');
const items = [
  ['character', '#e2334f', '<circle cx="48" cy="38" r="13"/><path d="M23 75c2-16 12-24 25-24s23 8 25 24"/>'],
  ['tidemark', '#f6ece3', '<path d="m48 18 28 14-28 14-28-14Z"/><path d="m20 48 28 14 28-14"/><path d="m20 62 28 14 28-14"/>'],
  ['skill', '#6f8496', '<path d="m48 14 7 21 21 7-21 7-7 21-7-21-21-7 21-7Z"/><path d="m70 66 3 8 8 3-8 3-3 8-3-8-8-3 8-3Z"/>'],
  ['resonance', '#8b819a', '<circle cx="48" cy="48" r="13"/><ellipse cx="48" cy="48" rx="32" ry="14"/><ellipse cx="48" cy="48" rx="14" ry="32"/>'],
  ['weapon', '#e2334f', '<path d="m25 72 34-34 10-3 3-10-10 3-34 34Z"/><path d="m22 69 8 8"/><path d="m29 62 8 8"/>'],
  ['artifact', '#f6ece3', '<path d="m48 16 25 14v28L48 72 23 58V30Z"/><path d="m48 30 13 8v14l-13 8-13-8V38Z"/>'],
  ['equipment', '#8fb3a5', '<circle cx="48" cy="48" r="18"/><path d="M48 20v10M48 66v10M20 48h10M66 48h10"/><circle cx="48" cy="48" r="5"/>'],
  ['enemy', '#e2334f', '<path d="M31 27 20 18v20M65 27l11-9v20"/><path d="M30 34c0-10 8-17 18-17s18 7 18 17v18c0 8-8 15-18 15s-18-7-18-15Z"/><circle cx="41" cy="49" r="3"/><circle cx="55" cy="49" r="3"/><path d="m43 62 5-4 5 4"/>'],
  ['item', '#8fb3a5', '<path d="m48 18 26 14v28L48 74 22 60V32Z"/><path d="m22 32 26 14 26-14M48 46v28"/>']
];

fs.mkdirSync(OUT, { recursive: true });
for (const [name, accent, symbol] of items) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" role="img" aria-label="${name} placeholder">
  <defs>
    <radialGradient id="g" cx="50%" cy="35%" r="70%">
      <stop offset="0" stop-color="${accent}" stop-opacity=".18"/>
      <stop offset="1" stop-color="#0d0f14" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="96" height="96" rx="14" fill="#0d0f14"/>
  <rect x="1" y="1" width="94" height="94" rx="13" fill="url(#g)" stroke="#34343a"/>
  <rect x="10" y="10" width="76" height="76" rx="9" fill="none" stroke="#ffffff" stroke-opacity=".05"/>
  <g fill="none" stroke="${accent}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".9">
    ${symbol}
  </g>
</svg>
`;
  fs.writeFileSync(path.join(OUT, `${name}.svg`), svg);
}
console.log(JSON.stringify({ directory: path.relative(ROOT, OUT), files: items.length }));
