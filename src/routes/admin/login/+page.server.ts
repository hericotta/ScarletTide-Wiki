import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { ADMIN_PASSWORD_HASH, ADMIN_SESSION_SECRET } from '$app/env/private';
import {
  ADMIN_COOKIE,
  SESSION_TTL_SECONDS,
  createLoginLimiter,
  signSession,
  verifyPassword
} from '#lib/server/admin-auth.js';

const limiter = createLoginLimiter();

function safeAdminRedirect(value: string | null) {
  if (!value || value.startsWith('//')) return '/admin';
  if (value === '/admin' || value.startsWith('/admin/') || value.startsWith('/admin?')) return value;
  return '/admin';
}

export const load: PageServerLoad = ({ locals, url }) => {
  if (locals.admin) throw redirect(303, safeAdminRedirect(url.searchParams.get('redirect')));
  return {
    configured: locals.adminConfigured,
    redirectTo: safeAdminRedirect(url.searchParams.get('redirect'))
  };
};

export const actions: Actions = {
  login: async ({ request, cookies, url, getClientAddress }) => {
    if (!ADMIN_PASSWORD_HASH || !ADMIN_SESSION_SECRET) {
      return fail(503, { error: 'not-configured' });
    }

    const form = await request.formData();
    const password = String(form.get('password') ?? '');
    const redirectTo = safeAdminRedirect(String(form.get('redirect') ?? '/admin'));
    if (!password) return fail(400, { error: 'empty', redirectTo });

    const key = getClientAddress();
    if (limiter.isBlocked(key)) {
      return fail(429, {
        error: 'rate-limited',
        retryAfter: limiter.retryAfterSeconds(key),
        redirectTo
      });
    }

    if (!verifyPassword(password, ADMIN_PASSWORD_HASH)) {
      limiter.fail(key);
      return fail(400, {
        error: 'invalid-credentials',
        retryAfter: limiter.retryAfterSeconds(key),
        redirectTo
      });
    }

    limiter.reset(key);
    cookies.set(ADMIN_COOKIE, signSession(ADMIN_SESSION_SECRET), {
      path: '/',
      httpOnly: true,
      sameSite: 'strict',
      secure: url.protocol === 'https:',
      maxAge: SESSION_TTL_SECONDS
    });
    throw redirect(303, redirectTo);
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
