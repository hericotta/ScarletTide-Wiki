import type { RequestHandler } from './$types';
import { isAvailableLocale } from '#lib/languages';
import { redirect } from '@sveltejs/kit';

export const GET: RequestHandler = ({ params, cookies, url }) => {
  const locale = params.locale;
  if (!isAvailableLocale(locale)) {
    return new Response('Unsupported locale', { status: 400 });
  }
  cookies.set('locale', locale, {
    path: '/',
    httpOnly: false,
    sameSite: 'lax',
    secure: url.protocol === 'https:',
    maxAge: 60 * 60 * 24 * 365
  });
  const target = url.searchParams.get('redirect');
  let safeTarget =
    target && target.startsWith('/') && !target.startsWith('//') && !target.startsWith('/\\')
      ? target
      : '/';
  // Never bounce back into the locale switcher itself.
  if (safeTarget === '/api/locale' || safeTarget.startsWith('/api/locale/')) safeTarget = '/';
  // Keep query parameters that were not part of the redirect target.
  try {
    const resolved = new URL(safeTarget, url.origin);
    if (resolved.origin === url.origin) {
      for (const [key, value] of url.searchParams) {
        if (key !== 'redirect' && !resolved.searchParams.has(key)) {
          resolved.searchParams.append(key, value);
        }
      }
      safeTarget = `${resolved.pathname}${resolved.search}${resolved.hash}`;
    }
  } catch {
    safeTarget = '/';
  }
  throw redirect(303, safeTarget);
};
