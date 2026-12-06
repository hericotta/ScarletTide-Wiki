import fs from 'node:fs';
import path from 'node:path';
import { fetchCrowdinSnapshot, matchCrowdinSnapshot } from '../src/lib/server/crowdin.js';

const token = process.env.CROWDIN_API_TOKEN;
const projectId = process.env.CROWDIN_PROJECT_ID;
const languageId = process.env.CROWDIN_LANGUAGE_ID || 'vi';

if (!token) {
  console.error('CROWDIN_API_TOKEN is not set.');
  console.error('Add it to .env (never commit it) or export it in the shell.');
  process.exit(1);
}

try {
  if (!projectId) {
    const response = await fetch('https://api.crowdin.com/api/v2/projects?limit=50', {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' }
    });
    if (!response.ok) {
      throw new Error(`Crowdin API returned HTTP ${response.status}. Check the token and its project scopes.`);
    }
    const body = await response.json();
    const projects = Array.isArray(body?.data) ? body.data.map((entry) => entry?.data ?? entry) : [];
    console.log('Projects visible to this token:');
    for (const project of projects) {
      console.log(`  ${project.id}\t${project.name}\t${project.identifier ?? ''}`);
    }
    if (!projects.length) console.log('  (none)');
    console.log('\nSet CROWDIN_PROJECT_ID to one of the IDs above, then run npm run crowdin:check again.');
    process.exit(0);
  }

  console.log(`Fetching Crowdin project ${projectId}, language ${languageId}...`);
  const snapshot = await fetchCrowdinSnapshot({ token, projectId, languageId });
  const localization = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', 'normalized', 'localization.json'), 'utf8'));
  const zhMap = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data', 'source', 'StringCn_zh-Hans.textmap.json'), 'utf8'));
  const preview = matchCrowdinSnapshot({
    strings: snapshot.strings,
    translations: snapshot.translations,
    zhMap,
    viMap: localization.vi
  });

  console.log(`Source strings: ${preview.strings}`);
  console.log(`Translations:   ${preview.translations}`);
  console.log(`Matched keys:   ${preview.matchedKeys}`);
  console.log(`Changed:        ${preview.changed}`);
  console.log(`New:            ${preview.samples.filter((sample) => sample.status === 'new').length} (sample)`);
  console.log(`Unchanged:      ${preview.unchanged}`);
  console.log(`Ambiguous:      ${preview.ambiguous}`);
  if (preview.samples.length) {
    console.log('\nFirst samples:');
    for (const sample of preview.samples.slice(0, 10)) {
      console.log(`  [${sample.status}] ${sample.key}`);
      console.log(`    current: ${sample.current ?? '—'}`);
      console.log(`    next:    ${sample.next ?? '(conflict)'}`);
    }
  }
  console.log('\nPreview only: nothing was written.');
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
