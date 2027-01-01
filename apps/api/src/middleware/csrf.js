import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
// Signed external webhooks that do not use browser cookies.
const CSRF_EXEMPT_PATHS = new Set(['/api/v1/payments/webhook']);
const TOKEN_HEX_LENGTH = 64;

export function generateCsrfToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function setCsrfCookie(res, token) {
  res.cookie(env.csrfCookieName, token, {
    httpOnly: false,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: '/',
    maxAge: env.sessionMaxAgeMs,
  });
}

export function ensureCsrfToken(req, res) {
  if (typeof res.locals?.csrfToken === 'string' && res.locals.csrfToken.length === TOKEN_HEX_LENGTH) {
    return res.locals.csrfToken;
  }
  const existing = req.cookies?.[env.csrfCookieName];
  if (typeof existing === 'string' && existing.length === TOKEN_HEX_LENGTH) {
    if (res.locals) res.locals.csrfToken = existing;
    return existing;
  }
  const token = generateCsrfToken();
  setCsrfCookie(res, token);
  if (res.locals) res.locals.csrfToken = token;
  return token;
}

function tokensMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== TOKEN_HEX_LENGTH || b.length !== TOKEN_HEX_LENGTH) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function extractRequestOrigin(req) {
  const originHeader = req.headers.origin;
  if (originHeader) {
    const clean = String(originHeader).trim().replace(/\/+$/, '');
    return { origin: clean, invalid: false };
  }
  const referer = req.headers.referer;
  if (referer) {
    try {
      return { origin: new URL(String(referer)).origin, invalid: false };
    } catch {
      return { origin: '', invalid: true };
    }
  }
  return { origin: '', invalid: false };
}

/**
 * Double-submit cookie CSRF protection + Origin/Referer validation for state-changing requests.
 */
export function csrfProtection(req, res, next) {
  if (req.method === 'OPTIONS') {
    return next();
  }
  if (SAFE_METHODS.has(req.method)) {
    ensureCsrfToken(req, res);
    return next();
  }

  const cleanPath = req.originalUrl.split('?')[0];
  if (CSRF_EXEMPT_PATHS.has(cleanPath)) return next();

  const { origin, invalid } = extractRequestOrigin(req);
  if (invalid || (origin && !env.clientOrigins.includes(origin))) {
    return next(ApiError.forbidden('Cross-origin request blocked'));
  }

  const cookieToken = req.cookies?.[env.csrfCookieName];
  const headerToken = req.headers['x-csrf-token'];

  if (!tokensMatch(cookieToken, headerToken)) {
    return next(ApiError.forbidden('Invalid or missing CSRF token'));
  }
  next();
}
