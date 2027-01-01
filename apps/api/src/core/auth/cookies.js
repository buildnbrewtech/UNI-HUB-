import { env } from '../../config/env.js';

function baseCookieOptions() {
  return {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: '/',
  };
}

export function setSessionCookie(res, token) {
  res.cookie(env.sessionCookieName, token, {
    ...baseCookieOptions(),
    maxAge: env.sessionMaxAgeMs,
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(env.sessionCookieName, baseCookieOptions());
}
