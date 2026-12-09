import type { Handle } from '@sveltejs/kit/hooks';
import { ADMIN_PASSWORD_HASH, ADMIN_SESSION_SECRET } from '$app/env/private';
import { defaultLocale, htmlLangForLocale, isAvailableLocale } from '#lib/languages';
import { ADMIN_COOKIE, isAuthConfigured, verifySession } from '#lib/server/admin-auth.js';

export const handle: Handle = async ({ event, resolve }) => {
  const cookie = event.cookies.get('locale');
  event.locals.locale = isAvailableLocale(cookie) ? (cookie as string) : defaultLocale();

  const authConfigured = isAuthConfigured({
    passwordHash: ADMIN_PASSWORD_HASH,
    secret: ADMIN_SESSION_SECRET
  });
  const session = authConfigured
    ? verifySession(ADMIN_SESSION_SECRET as string, event.cookies.get(ADMIN_COOKIE))
    : null;
  event.locals.adminConfigured = authConfigured;
  event.locals.admin = Boolean(session);

  const response = await resolve(event, {
    transformPageChunk: ({ html }) => html.replace('%lang%', htmlLangForLocale(event.locals.locale))
  });

  response.headers.set('x-content-type-options', 'nosniff');
  response.headers.set('x-frame-options', 'DENY');
  response.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
  response.headers.set('permissions-policy', 'camera=(), microphone=(), geolocation=()');
  response.headers.set(
    'content-security-policy',
    "frame-ancestors 'none'; base-uri 'self'; object-src 'none'"
  );
  response.headers.set('strict-transport-security', 'max-age=31536000');

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('text/html') && !response.headers.has('cache-control')) {
    response.headers.set('cache-control', 'private, no-cache, must-revalidate');
    response.headers.set('vary', 'cookie');
  }

  return response;
};
