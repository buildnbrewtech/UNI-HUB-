import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

// Force production-mode cookie/CORS/CSRF behavior for this isolated test suite.
process.env.NODE_ENV = 'production';
process.env.JWT_SECRET = 'test-prod-secret-cross-domain-auth-32bytes';
process.env.CLIENT_ORIGIN = 'https://uni-hub-gy7g.onrender.com';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/uniihub_test_unused';
process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
process.env.CLOUDINARY_API_KEY = 'test-key';
process.env.CLOUDINARY_API_SECRET = 'test-secret';
process.env.PRIVATE_STORAGE_PROVIDER = 'cloudinary';
process.env.RAZORPAY_KEY_ID = 'rzp_test_dummy_key';
process.env.RAZORPAY_KEY_SECRET = 'rzp_test_dummy_secret';
process.env.RAZORPAY_WEBHOOK_SECRET = '';
process.env.SMS_WEBHOOK_URL = '';
process.env.SMS_API_KEY = '';

const { buildStorageConfig, env } = await import('../src/config/env.js');
const { createApp } = await import('../src/app.js');
const { setSessionCookie, clearSessionCookie } = await import('../src/core/auth/cookies.js');
const { smsService } = await import('../src/core/notifications/sms.service.js');

const ALLOWED_ORIGIN = 'https://uni-hub-gy7g.onrender.com';
const EVIL_ORIGIN = 'https://evil.example.com';

describe('Phase 9 — Cross-Domain Auth Cookies, CSRF, CORS & Production Startup Config', () => {
  let server;
  let baseUrl;

  before(async () => {
    const app = createApp();
    // Lightweight routes to verify exact session cookie set/clear attributes without DB.
    app.post('/__test/set-session', (_req, res) => {
      setSessionCookie(res, 'dummy-jwt-token');
      res.json({ success: true });
    });
    app.post('/__test/clear-session', (_req, res) => {
      clearSessionCookie(res);
      res.json({ success: true });
    });

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  it('uses SameSite=None; Secure for production cookies and allows exact-origin CORS preflight only', async () => {
    assert.equal(env.isProduction, true);
    assert.equal(env.cookieSameSite, 'none');
    assert.equal(env.cookieSecure, true);

    // Allowed origin OPTIONS preflight
    const preflightOk = await fetch(`${baseUrl}/auth/login`, {
      method: 'OPTIONS',
      headers: {
        Origin: ALLOWED_ORIGIN,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type,Authorization,X-CSRF-Token',
      },
    });
    assert.equal(preflightOk.status, 204);
    assert.equal(preflightOk.headers.get('access-control-allow-origin'), ALLOWED_ORIGIN);
    assert.equal(preflightOk.headers.get('access-control-allow-credentials'), 'true');
    assert.match(preflightOk.headers.get('access-control-allow-methods') || '', /PATCH/);
    assert.match(preflightOk.headers.get('access-control-allow-methods') || '', /DELETE/);
    assert.match(preflightOk.headers.get('access-control-allow-headers') || '', /X-CSRF-Token/i);
    assert.match(preflightOk.headers.get('access-control-allow-headers') || '', /Authorization/i);
    assert.equal(
      (preflightOk.headers.getSetCookie?.() || []).length,
      0,
      'OPTIONS preflight must not emit Set-Cookie',
    );

    // Disallowed origin OPTIONS preflight -> no ACAO header, never wildcard *
    const preflightBad = await fetch(`${baseUrl}/auth/login`, {
      method: 'OPTIONS',
      headers: {
        Origin: EVIL_ORIGIN,
        'Access-Control-Request-Method': 'POST',
      },
    });
    assert.equal(preflightBad.headers.get('access-control-allow-origin'), null);

    // GET /auth/csrf emits EXACTLY ONE CSRF cookie matching JSON body token
    const csrfRes = await fetch(`${baseUrl}/auth/csrf`, {
      method: 'GET',
      headers: { Origin: ALLOWED_ORIGIN },
    });
    assert.equal(csrfRes.status, 200);
    assert.equal(csrfRes.headers.get('access-control-allow-origin'), ALLOWED_ORIGIN);
    const setCookies = csrfRes.headers.getSetCookie?.() || [];
    assert.equal(setCookies.length, 1, 'Expected exactly one uniihub_csrf Set-Cookie header');
    assert.match(setCookies[0], /SameSite=None/i);
    assert.match(setCookies[0], /Secure/i);
    const csrfJson = await csrfRes.json();
    const token = csrfJson.data.csrfToken;
    assert.equal(token.length, 64);
    assert.ok(setCookies[0].includes(`uniihub_csrf=${token}`), 'Cookie and JSON CSRF token must match');
  });

  it('rejects missing/mismatched CSRF tokens and unauthorized Origin or Referer headers', async () => {
    const csrfRes = await fetch(`${baseUrl}/auth/csrf`, {
      method: 'GET',
      headers: { Origin: ALLOWED_ORIGIN },
    });
    const { data } = await csrfRes.json();
    const cookiePair = (csrfRes.headers.getSetCookie?.() || [])[0].split(';')[0];

    // Missing X-CSRF-Token
    const missingToken = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: { Origin: ALLOWED_ORIGIN, Cookie: cookiePair },
    });
    assert.equal(missingToken.status, 403);

    // Mismatched X-CSRF-Token
    const wrongToken = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: {
        Origin: ALLOWED_ORIGIN,
        Cookie: cookiePair,
        'X-CSRF-Token': 'a'.repeat(64),
      },
    });
    assert.equal(wrongToken.status, 403);

    // Unauthorized Origin even with valid CSRF token
    const evilOriginRes = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: {
        Origin: EVIL_ORIGIN,
        Cookie: cookiePair,
        'X-CSRF-Token': data.csrfToken,
      },
    });
    assert.equal(evilOriginRes.status, 403);

    // Unauthorized Referer when Origin is absent
    const evilRefererRes = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: {
        Referer: `${EVIL_ORIGIN}/dashboard`,
        Cookie: cookiePair,
        'X-CSRF-Token': data.csrfToken,
      },
    });
    assert.equal(evilRefererRes.status, 403);

    // Valid Origin + matching cookie + X-CSRF-Token succeeds and clears session with matching flags
    const logoutOk = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: {
        Origin: ALLOWED_ORIGIN,
        Cookie: cookiePair,
        'X-CSRF-Token': data.csrfToken,
      },
    });
    assert.equal(logoutOk.status, 200);
    const logoutCookies = logoutOk.headers.getSetCookie?.() || [];
    const clearedSession = logoutCookies.find((c) => c.startsWith('uniihub_session='));
    assert.ok(clearedSession, 'Logout must clear uniihub_session cookie');
    assert.match(clearedSession, /HttpOnly/i);
    assert.match(clearedSession, /Secure/i);
    assert.match(clearedSession, /SameSite=None/i);
  });

  it('supports Cloudinary private-doc opt-in in production and keeps SMS cleanly disabled', async () => {
    // Explicit Cloudinary private storage mode succeeds without fake S3 credentials
    const cloudOnlyCfg = buildStorageConfig({
      NODE_ENV: 'production',
      CLOUDINARY_CLOUD_NAME: 'real-cloud',
      CLOUDINARY_API_KEY: 'real-key',
      CLOUDINARY_API_SECRET: 'real-secret',
      PRIVATE_STORAGE_PROVIDER: 'cloudinary',
    });
    assert.equal(cloudOnlyCfg.cloudinary.enabled, true);
    assert.equal(cloudOnlyCfg.useCloudinaryForPrivate, true);
    assert.equal(cloudOnlyCfg.privateS3.enabled, false);

    // Partial S3 credentials still fail closed
    assert.throws(
      () =>
        buildStorageConfig({
          NODE_ENV: 'production',
          CLOUDINARY_CLOUD_NAME: 'real-cloud',
          CLOUDINARY_API_KEY: 'real-key',
          CLOUDINARY_API_SECRET: 'real-secret',
          PRIVATE_STORAGE_PROVIDER: 'cloudinary',
          PRIVATE_S3_BUCKET: 'only-bucket-set',
        }),
      /PRIVATE_S3_ENDPOINT/,
    );

    // SMS disabled in production returns skipped rather than throwing 500
    const smsRes = await smsService.sendOtp({ phone: '9876543210', otp: '123456', purpose: 'register' });
    assert.equal(smsRes.delivered, false);
    assert.equal(smsRes.mode, 'sms_disabled');
  });
});
