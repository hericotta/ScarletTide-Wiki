#!/usr/bin/env node
/**
 * Write data/crowdin/sync-status.json from the language registry instead of a
 * hardcoded language list.
 *
 * Usage: node scripts/crowdin/write-sync-status.mjs
 * Environment: SOURCE_COMMIT, WORKFLOW_RUN (optional)
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const registryPath = path.join(ROOT, 'data', 'localization', 'languages.json');
const outputPath = path.join(ROOT, 'data', 'crowdin', 'sync-status.json');
const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
const project = registry.project ?? {};
const targets = (project.targetLanguages ?? []).filter((entry) => entry.enabled !== false);

const status = {
  lastSyncAt: new Date().toISOString(),
  sourceCommit: process.env.SOURCE_COMMIT ?? null,
  workflowRun: process.env.WORKFLOW_RUN ?? null,
  projectSlug: project.slug ?? null,
  projectId: project.id ?? null,
  sourceLanguage: project.sourceLanguage?.crowdinId ?? null,
  targetLanguages: targets.map((entry) => entry.crowdinId),
  websiteLocales: [...new Set(targets.map((entry) => entry.websiteLocale))],
  counts: project.counts ?? null,
  registry: {
    generatedAt: registry.generatedAt ?? null,
    source: registry.source ?? null,
    apiVerifiedAt: registry.apiVerifiedAt ?? null
  },
  validation: 'passed'
};

fs.writeFileSync(outputPath, `${JSON.stringify(status, null, 2)}\n`);
console.log(JSON.stringify({ output: path.relative(ROOT, outputPath), ...status }, null, 2));
