const API_BASE = 'https://api.crowdin.com/api/v2';
const PAGE_LIMIT = 500;

function collapse(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

async function fetchAll(fetchImpl, url, token) {
  const rows = [];
  for (let offset = 0; ; offset += PAGE_LIMIT) {
    const next = new URL(url);
    next.searchParams.set('limit', String(PAGE_LIMIT));
    next.searchParams.set('offset', String(offset));
    const response = await fetchImpl(next, {
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/json',
        'user-agent': 'ScarletTide-Wiki/0.1'
      }
    });
    if (!response.ok) {
      let message = `Crowdin API returned HTTP ${response.status}.`;
      try {
        const body = await response.json();
        if (body?.error?.message) message = `${message} ${body.error.message}`;
      } catch {
        // Keep the HTTP status message.
      }
      throw new Error(message);
    }
    const body = await response.json();
    const page = Array.isArray(body?.data) ? body.data.map((entry) => entry?.data ?? entry) : [];
    rows.push(...page);
    if (page.length < PAGE_LIMIT) break;
  }
  return rows;
}

/**
 * Fetch source strings and VI translations from the Crowdin API. This is a
 * read-only operation; it never writes to the project or to disk.
 *
 * @param {{
 *   token: string;
 *   projectId: string | number;
 *   languageId?: string;
 *   fetchImpl?: typeof fetch;
 * }} options
 */
export async function fetchCrowdinSnapshot({ token, projectId, languageId = 'vi', fetchImpl = fetch }) {
  if (!token) throw new Error('CROWDIN_API_TOKEN is required.');
  if (!projectId) throw new Error('CROWDIN_PROJECT_ID is required.');
  const project = encodeURIComponent(String(projectId));
  const language = encodeURIComponent(languageId);

  const [strings, translations] = await Promise.all([
    fetchAll(fetchImpl, `${API_BASE}/projects/${project}/strings`, token),
    fetchAll(fetchImpl, `${API_BASE}/projects/${project}/languages/${language}/translations`, token)
  ]);

  return { strings, translations, languageId };
}

/**
 * Match Crowdin translations back to TextMap keys. A key is used only when
 * the Crowdin identifier matches a TextMap key or the source text maps to
 * exactly one TextMap key. Conflicting translations are reported, not guessed.
 *
 * @param {{
 *   strings: Array<any>;
 *   translations: Array<any>;
 *   zhMap: Record<string, string>;
 *   viMap: Record<string, string>;
 *   sampleLimit?: number;
 * }} options
 */
export function matchCrowdinSnapshot({ strings, translations, zhMap, viMap, sampleLimit = 50 }) {
  const keysBySource = new Map();
  for (const [key, value] of Object.entries(zhMap)) {
    const text = collapse(value);
    if (!text) continue;
    if (!keysBySource.has(text)) keysBySource.set(text, new Set());
    keysBySource.get(text).add(key);
  }

  const keyByStringId = new Map();
  let unmatchedStrings = 0;
  for (const row of strings) {
    const identifier = row.identifier || row.context || '';
    let key = Object.hasOwn(zhMap, identifier) ? identifier : null;
    if (!key) {
      const candidates = keysBySource.get(collapse(row.text));
      if (candidates?.size === 1) key = [...candidates][0];
    }
    if (key) keyByStringId.set(row.id, key);
    else unmatchedStrings += 1;
  }

  const textsByKey = new Map();
  for (const row of translations) {
    const key = keyByStringId.get(row.stringId);
    if (!key) continue;
    const text = String(row.text ?? '').trim();
    if (!text) continue;
    if (!textsByKey.has(key)) textsByKey.set(key, new Set());
    textsByKey.get(key).add(text);
  }

  let changed = 0;
  let unchanged = 0;
  let ambiguous = 0;
  const samples = [];
  for (const [key, texts] of textsByKey) {
    if (texts.size !== 1) {
      ambiguous += 1;
      if (samples.length < sampleLimit) {
        samples.push({ key, current: viMap[key] ?? null, next: null, status: 'ambiguous', options: [...texts].slice(0, 5) });
      }
      continue;
    }
    const next = [...texts][0];
    const current = viMap[key] ?? null;
    if (next === current) {
      unchanged += 1;
      continue;
    }
    changed += 1;
    if (samples.length < sampleLimit) samples.push({ key, current, next, status: current ? 'changed' : 'new' });
  }

  return {
    strings: strings.length,
    translations: translations.length,
    matchedStrings: keyByStringId.size,
    unmatchedStrings,
    matchedKeys: textsByKey.size,
    changed,
    unchanged,
    ambiguous,
    samples
  };
}
