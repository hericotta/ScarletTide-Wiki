import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, '..', 'scripts/crowdin/prune-untranslated.mjs');

test('prunes only zero-usable-string files of not-ready languages', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zeroera-prune-'));
  fs.mkdirSync(path.join(root, 'data/localization'), { recursive: true });
  fs.mkdirSync(path.join(root, 'data/crowdin/ja/data/source'), { recursive: true });
  fs.mkdirSync(path.join(root, 'data/crowdin/en/data/source'), { recursive: true });
  const emptyFile = 'data/crowdin/ja/data/source/strings.json';
  const keepFile = 'data/crowdin/ja/data/source/keep.json';
  const englishFile = 'data/crowdin/en/data/source/strings.json';
  for (const file of [emptyFile, keepFile, englishFile]) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), JSON.stringify({ hello: 'x' }));
  }
  fs.writeFileSync(
    path.join(root, 'data/localization/languages.json'),
    JSON.stringify({
      project: {
        targetLanguages: [
          {
            crowdinId: 'ja',
            translationReady: false,
            translationDirectories: ['ja'],
            translationFiles: [
              { status: 'present', usableStrings: 0, file: emptyFile },
              { status: 'present', usableStrings: 5, file: keepFile },
              { status: 'missing', usableStrings: 0, file: 'data/crowdin/ja/missing.json' }
            ]
          },
          {
            crowdinId: 'en',
            translationReady: true,
            translationDirectories: ['en'],
            translationFiles: [{ status: 'present', usableStrings: 10, file: englishFile }]
          }
        ]
      }
    })
  );

  const result = spawnSync(process.execPath, [SCRIPT], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.removed, 1);
  assert.equal(fs.existsSync(path.join(root, emptyFile)), false);
  assert.equal(fs.existsSync(path.join(root, keepFile)), true);
  assert.equal(fs.existsSync(path.join(root, englishFile)), true);
  fs.rmSync(root, { recursive: true, force: true });
});

test('dry-run reports removals without deleting files', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zeroera-prune-dry-'));
  fs.mkdirSync(path.join(root, 'data/localization'), { recursive: true });
  fs.mkdirSync(path.join(root, 'data/crowdin/ja'), { recursive: true });
  const file = 'data/crowdin/ja/strings.json';
  fs.writeFileSync(path.join(root, file), '{}');
  fs.writeFileSync(
    path.join(root, 'data/localization/languages.json'),
    JSON.stringify({
      project: {
        targetLanguages: [
          {
            crowdinId: 'ja',
            translationReady: false,
            translationDirectories: ['ja'],
            translationFiles: [{ status: 'present', usableStrings: 0, file }]
          }
        ]
      }
    })
  );
  const result = spawnSync(process.execPath, [SCRIPT, '--dry-run'], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).removed, 1);
  assert.equal(fs.existsSync(path.join(root, file)), true);
  fs.rmSync(root, { recursive: true, force: true });
});
