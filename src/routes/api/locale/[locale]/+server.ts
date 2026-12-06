import type { RequestHandler } from './$types';
import { isLocale } from '#lib/i18n';
import { redirect } from '@sveltejs/kit';

export const GET: RequestHandler = ({ params, cookies, url }) => {
  const locale = params.locale;
  if (!isLocale(locale)) {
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
  const safeTarget = target && target.startsWith('/') && !target.startsWith('//') ? target : '/';
  throw redirect(303, safeTarget);
};
