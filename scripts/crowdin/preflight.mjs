#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const FILE_MAP = path.join(ROOT, 'data', 'crowdin', 'file-map.json');
const CROWDIN_CONFIG = path.join(ROOT, 'crowdin.yml');
const args = new Set(process.argv.slice(2));
const requireToken = args.has('--require-token');
const verifyApi = args.has('--verify-api');

function fail(message) {
  console.error(`crowdin preflight: ${message}`);
  process.exit(1);
}

if (!fs.existsSync(FILE_MAP)) fail(`missing ${path.relative(ROOT, FILE_MAP)}`);
if (!fs.existsSync(CROWDIN_CONFIG)) fail('missing crowdin.yml');

const map = JSON.parse(fs.readFileSync(FILE_MAP, 'utf8'));
const config = fs.readFileSync(CROWDIN_CONFIG, 'utf8');
const projectId = process.env.CROWDIN_PROJECT_ID || String(map.projectId);
if (!/^\d+$/.test(projectId)) fail('CROWDIN_PROJECT_ID must be numeric');
const expectedTargets = Array.isArray(map.targetLanguages) ? map.targetLanguages.map(String) : [];
if (expectedTargets.length === 0) fail('file-map.json must list targetLanguages');
if (new Set(expectedTargets).size !== expectedTargets.length) {
  fail('file-map.json targetLanguages contains duplicates');
}
const exportBlock = config.match(/export_languages:\s*\n((?:\s*-\s*\w+\s*\n?)+)/)?.[1] ?? '';
const configuredExports = [...exportBlock.matchAll(/-\s*(\w+)/g)].map((match) => match[1]);
for (const expected of expectedTargets) {
  if (!configuredExports.includes(expected)) {
    fail(`crowdin.yml export_languages does not include ${expected}`);
  }
}
if (!config.includes('project_id_env: CROWDIN_PROJECT_ID')) {
  fail('crowdin.yml must read the project ID from CROWDIN_PROJECT_ID');
}
if (!config.includes('api_token_env: CROWDIN_PERSONAL_TOKEN')) {
  fail('crowdin.yml must read the token from CROWDIN_PERSONAL_TOKEN');
}
if (/^\s*api_token\s*:/m.test(config) || /^\s*project_id\s*:/m.test(config)) {
  fail('crowdin.yml must not contain literal credentials');
}

const seen = new Set();
for (const entry of map.files ?? []) {
  if (!entry.source || !entry.crowdinPath) fail('file-map entries need source and crowdinPath');
  if (seen.has(entry.crowdinPath)) fail(`duplicate Crowdin path ${entry.crowdinPath}`);
  seen.add(entry.crowdinPath);
  if (!fs.existsSync(path.join(ROOT, entry.source))) {
    fail(`source file is missing: ${entry.source}`);
  }
}

const token = process.env.CROWDIN_PERSONAL_TOKEN || '';
if (requireToken && !token) {
  fail('CROWDIN_PERSONAL_TOKEN is not available in this environment');
}
if (verifyApi && !token) {
  fail('CROWDIN_PERSONAL_TOKEN is required for API verification');
}

let apiVerified = false;
if (verifyApi) {
  const response = await fetch(`https://api.crowdin.com/api/v2/projects/${projectId}`, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/json',
      'user-agent': 'ZeroERA-Wiki-Crowdin-Preflight'
    }
  });
  if (!response.ok) {
    fail(`Crowdin API returned HTTP ${response.status}; check token scope and project access`);
  }
  const payload = await response.json();
  const project = payload?.data ?? {};
  const identifier = String(project.identifier ?? project.name ?? '');
  const sourceLanguage = String(project.sourceLanguageId ?? '');
  const targetLanguages = Array.isArray(project.targetLanguageIds)
    ? project.targetLanguageIds.map(String)
    : [];
  if (identifier && identifier !== map.projectSlug) {
    fail(`project ${projectId} identifier is ${identifier}, expected ${map.projectSlug}`);
  }
  if (sourceLanguage && sourceLanguage !== map.sourceLanguage) {
    fail(`project source language is ${sourceLanguage}, expected ${map.sourceLanguage}`);
  }
  for (const expected of expectedTargets) {
    if (targetLanguages.length > 0 && !targetLanguages.includes(expected)) {
      fail(`project does not list target language ${expected}`);
    }
  }
  apiVerified = true;
}

console.log(
  JSON.stringify(
    {
      projectSlug: map.projectSlug,
      projectId,
      sourceLanguage: map.sourceLanguage,
      targetLanguages: expectedTargets,
      mappedFiles: map.files?.length ?? 0,
      tokenPresent: Boolean(token),
      apiVerified
    },
    null,
    2
  )
);
