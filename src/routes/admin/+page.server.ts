import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { CROWDIN_API_TOKEN, CROWDIN_LANGUAGE_ID, CROWDIN_PROJECT_ID } from '$app/env/private';
import { getLocalization, getMeta, getTablesIndex, getTextMap } from '#lib/server/data';
import {
  IMPORT_LIMITS,
  ImportAnalysisError,
  analyzeJson,
  analyzeZip
} from '#lib/server/import-analysis.js';
import { fetchCrowdinSnapshot, matchCrowdinSnapshot } from '#lib/server/crowdin.js';
import { ADMIN_COOKIE } from '#lib/server/admin-auth.js';

export const load: PageServerLoad = ({ locals, url }) => {
  if (locals.adminConfigured && !locals.admin) {
    throw redirect(303, `/admin/login?redirect=${encodeURIComponent(url.pathname)}`);
  }
  const meta = getMeta();
  const tables = getTablesIndex();
  const localization = getLocalization();
  return {
    meta,
    tables,
    localization,
    admin: locals.admin,
    adminConfigured: locals.adminConfigured,
    crowdinConfigured: Boolean(CROWDIN_PROJECT_ID && CROWDIN_API_TOKEN),
    emptyTables: tables.filter((table) => table.empty),
    duplicateTables: tables.filter((table) => table.duplicateIds > 0)
  };
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export const actions: Actions = {
  inspect: async ({ request, locals }) => {
    if (locals.adminConfigured && !locals.admin) {
      return fail(401, { actionError: 'auth-required', inspect: null, payloadLength: 0 });
    }
    const form = await request.formData();
    const upload = form.get('file');
    let payload = String(form.get('payload') ?? '');
    if (upload && typeof upload === 'object' && 'size' in upload && Number(upload.size) > IMPORT_LIMITS.jsonBytes) {
      return { actionError: 'file-too-large', inspect: null, payloadLength: Number(upload.size) };
    }
    if (upload && typeof upload === 'object' && 'text' in upload && Number(upload.size) > 0) {
      payload = await (upload as File).text();
    }
    if (!payload.trim()) return { actionError: 'empty', inspect: null, payloadLength: 0 };
    const payloadBytes = new TextEncoder().encode(payload).byteLength;
    if (payloadBytes > IMPORT_LIMITS.jsonBytes) {
      return { actionError: 'too-large', inspect: null, payloadLength: payloadBytes };
    }
    try {
      const parsed = JSON.parse(payload);
      return { actionError: null, inspect: analyzeJson(parsed, payloadBytes), payloadLength: payloadBytes };
    } catch (error) {
      return {
        actionError: 'invalid-json',
        parseMessage: errorMessage(error),
        inspect: null,
        payloadLength: payloadBytes
      };
    }
  },

  inspectZip: async ({ request, locals }) => {
    if (locals.adminConfigured && !locals.admin) {
      return fail(401, { zipError: 'auth-required', zip: null, zipBytes: 0 });
    }
    const form = await request.formData();
    const upload = form.get('zip');
    if (!upload || typeof upload !== 'object' || !('arrayBuffer' in upload) || Number(upload.size) === 0) {
      return { zipError: 'empty', zip: null, zipBytes: 0 };
    }
    if (Number(upload.size) > IMPORT_LIMITS.zipBytes) {
      return { zipError: 'zip-too-large', zip: null, zipBytes: Number(upload.size) };
    }

    try {
      const buffer = new Uint8Array(await (upload as File).arrayBuffer());
      return { zipError: null, zip: analyzeZip(buffer), zipBytes: buffer.byteLength };
    } catch (error) {
      return {
        zipError: error instanceof ImportAnalysisError ? error.code : 'zip-invalid',
        zipMessage: errorMessage(error),
        zip: null,
        zipBytes: Number(upload.size)
      };
    }
  },

  syncCrowdin: async ({ locals }) => {
    if (locals.adminConfigured && !locals.admin) {
      return fail(401, { crowdinError: 'auth-required', crowdin: null });
    }
    if (!CROWDIN_PROJECT_ID || !CROWDIN_API_TOKEN) {
      return { crowdinError: 'not-configured', crowdin: null };
    }
    try {
      const snapshot = await fetchCrowdinSnapshot({
        token: CROWDIN_API_TOKEN,
        projectId: CROWDIN_PROJECT_ID,
        languageId: CROWDIN_LANGUAGE_ID || 'vi'
      });
      const localization = getLocalization();
      const preview = matchCrowdinSnapshot({
        strings: snapshot.strings,
        translations: snapshot.translations,
        zhMap: getTextMap(),
        viMap: localization.vi
      });
      return {
        crowdinError: null,
        crowdin: preview,
        crowdinFetchedAt: new Date().toISOString(),
        crowdinLanguage: snapshot.languageId
      };
    } catch (error) {
      return { crowdinError: 'fetch-failed', crowdinMessage: errorMessage(error), crowdin: null };
    }
  },

  logout: async ({ cookies, url }) => {
    cookies.delete(ADMIN_COOKIE, {
      path: '/',
      httpOnly: true,
      sameSite: 'strict',
      secure: url.protocol === 'https:'
    });
    throw redirect(303, '/admin');
  }
};
