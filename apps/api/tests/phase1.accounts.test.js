import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-phase1-accounts';
process.env.OTP_DEV_ECHO = 'true';
process.env.OTP_RESEND_COOLDOWN_SECONDS = '15';
process.env.CLIENT_ORIGIN = 'http://localhost:5173';

const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { createApp } = await import('../src/app.js');
const { User } = await import('../src/core/users/user.model.js');

/**
 * Stateful HTTP test client that maintains a cookie jar and CSRF header,
 * accurately simulating a browser talking to /api/v1.
 */
class CookieClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
    this.rawSetCookies = [];
  }

  updateCookies(res) {
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    this.rawSetCookies = setCookies;
    for (const header of setCookies) {
      const [pair] = header.split(';');
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      const val = pair.slice(eq + 1).trim();
      if (!val) this.cookies.delete(name);
      else this.cookies.set(name, val);
    }
  }

  cookieHeader() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  async request(method, path, { body, csrf = 'auto', headers = {} } = {}) {
    if (csrf === 'auto' && !['GET', 'HEAD', 'OPTIONS'].includes(method) && !this.cookies.has('uniihub_csrf')) {
      await this.request('GET', '/auth/csrf', { csrf: 'none' });
    }

    const reqHeaders = { Accept: 'application/json', ...headers };
    const cookieStr = this.cookieHeader();
    if (cookieStr) reqHeaders.Cookie = cookieStr;
    if (body !== undefined) reqHeaders['Content-Type'] = 'application/json';

    if (csrf === 'auto' && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      const token = this.cookies.get('uniihub_csrf');
      if (token) reqHeaders['X-CSRF-Token'] = token;
    } else if (typeof csrf === 'string' && csrf !== 'none' && csrf !== 'auto') {
      reqHeaders['X-CSRF-Token'] = csrf;
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: reqHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    this.updateCookies(res);
    const json = await res.json().catch(() => null);
    return { status: res.status, json, setCookies: this.rawSetCookies };
  }
}

describe('Phase 1 — Accounts (Roles, Mobile OTP, Cookie+CSRF Auth, Preferences & Profile)', () => {
  let server;
  let baseUrl;

  before(async () => {
    const host = process.env.TEST_MONGO_HOST || 'mongodb://127.0.0.1:27017';
    const uri = process.env.TEST_MONGODB_URI_P1 || `${host}/uniihub_test_p1`;
    await connectDB(uri);
    await mongoose.connection.db.dropDatabase();

    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}/api/v1`;
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.db.dropDatabase();
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
  });

  async function verifyPhoneWithOtp(client, phone, purpose) {
    const sendRes = await client.request('POST', '/auth/otp/send', {
      body: { phone, purpose },
    });
    assert.equal(sendRes.status, 200, `OTP send failed: ${JSON.stringify(sendRes.json)}`);
    assert.match(sendRes.json.data.devOtp, /^\d{6}$/);

    const verifyRes = await client.request('POST', '/auth/otp/verify', {
      body: { phone, purpose, otp: sendRes.json.data.devOtp },
    });
    assert.equal(verifyRes.status, 200);
    assert.ok(verifyRes.json.data.verificationToken);
    return verifyRes.json.data.verificationToken;
  }

  it('enforces CSRF protection on state-changing requests', async () => {
    const client = new CookieClient(baseUrl);
    await client.request('GET', '/auth/csrf');
    assert.ok(client.cookies.get('uniihub_csrf'), 'CSRF cookie must be issued');

    const missingHeader = await client.request('POST', '/auth/otp/send', {
      body: { phone: '9876500001', purpose: 'register' },
      csrf: 'none',
    });
    assert.equal(missingHeader.status, 403);

    const wrongHeader = await client.request('POST', '/auth/otp/send', {
      body: { phone: '9876500001', purpose: 'register' },
      csrf: '0'.repeat(64),
    });
    assert.equal(wrongHeader.status, 403);

    const badOrigin = await client.request('POST', '/auth/otp/send', {
      body: { phone: '9876500001', purpose: 'register' },
      headers: { Origin: 'https://evil.example.com' },
    });
    assert.equal(badOrigin.status, 403);
  });

  it('blocks public admin sign-up and unverified mobile registration', async () => {
    const client = new CookieClient(baseUrl);
    const adminAttempt = await client.request('POST', '/auth/register', {
      body: {
        name: 'Evil Admin',
        email: 'evil@uniihub.test',
        phone: '9876500002',
        password: 'password123',
        role: 'admin',
        phoneVerificationToken: 'fake-token',
      },
    });
    assert.equal(adminAttempt.status, 400);

    const noOtpAttempt = await client.request('POST', '/auth/register', {
      body: {
        name: 'No OTP User',
        email: 'nootp@uniihub.test',
        phone: '9876500002',
        password: 'password123',
        role: 'user',
        phoneVerificationToken: 'invalid-token',
      },
    });
    assert.equal(noOtpAttempt.status, 400);
  });

  it('enforces OTP cooldown, rejects wrong OTP, and consumes OTP token once', async () => {
    const client = new CookieClient(baseUrl);
    const phone = '9876500010';

    const first = await client.request('POST', '/auth/otp/send', {
      body: { phone, purpose: 'register' },
    });
    assert.equal(first.status, 200);

    const immediateResend = await client.request('POST', '/auth/otp/send', {
      body: { phone, purpose: 'register' },
    });
    assert.equal(immediateResend.status, 429);

    const badOtp = await client.request('POST', '/auth/otp/verify', {
      body: { phone, purpose: 'register', otp: '000000' },
    });
    assert.equal(badOtp.status, 400);

    const goodOtp = await client.request('POST', '/auth/otp/verify', {
      body: { phone, purpose: 'register', otp: first.json.data.devOtp },
    });
    assert.equal(goodOtp.status, 200);
    const token = goodOtp.json.data.verificationToken;

    const reg1 = await client.request('POST', '/auth/register', {
      body: {
        name: 'Uma Buyer',
        email: 'uma@uniihub.test',
        phone: '+91 98765-00010',
        password: 'password123',
        role: 'user',
        phoneVerificationToken: token,
      },
    });
    assert.equal(reg1.status, 201);
    assert.equal(reg1.json.data.user.phone, '9876500010');
    assert.equal(reg1.json.data.user.mobileVerified, true);
    assert.equal(reg1.json.data.user.passwordHash, undefined);
    assert.equal(reg1.json.data.token, undefined, 'JWT must not leak in JSON body');

    const sessionCookieHeader = reg1.setCookies.find((c) => c.startsWith('uniihub_session='));
    assert.ok(sessionCookieHeader, 'Session cookie must be set');
    assert.match(sessionCookieHeader, /HttpOnly/i);
    assert.match(sessionCookieHeader, /SameSite=Lax/i);

    // Token reuse must fail
    const client2 = new CookieClient(baseUrl);
    const reuseAttempt = await client2.request('POST', '/auth/register', {
      body: {
        name: 'Token Reuse',
        email: 'reuse@uniihub.test',
        phone,
        password: 'password123',
        role: 'user',
        phoneVerificationToken: token,
      },
    });
    assert.equal(reuseAttempt.status, 400);

    // Duplicate phone OTP send must fail with 409
    const dupPhoneOtp = await client2.request('POST', '/auth/otp/send', {
      body: { phone, purpose: 'register' },
    });
    assert.equal(dupPhoneOtp.status, 409);
  });

  it('registers owner and broker roles, authenticates via httpOnly cookie, and supports email/mobile login & logout', async () => {
    const ownerClient = new CookieClient(baseUrl);
    const ownerToken = await verifyPhoneWithOtp(ownerClient, '9876500020', 'register');
    const ownerReg = await ownerClient.request('POST', '/auth/register', {
      body: {
        name: 'Omkar Owner',
        email: 'owner@uniihub.test',
        phone: '9876500020',
        password: 'password123',
        role: 'owner',
        phoneVerificationToken: ownerToken,
      },
    });
    assert.equal(ownerReg.status, 201);
    assert.deepEqual(ownerReg.json.data.user.roles, ['owner']);

    const meRes = await ownerClient.request('GET', '/auth/me');
    assert.equal(meRes.status, 200);
    assert.equal(meRes.json.data.user.email, 'owner@uniihub.test');

    // Owner can create a listing via cookie+CSRF auth
    const createProp = await ownerClient.request('POST', '/properties', {
      body: {
        title: 'Owner Direct 2BHK Flat',
        description: 'Spacious flat directly listed by verified property owner.',
        type: 'apartment',
        listingType: 'sale',
        price: 6500000,
        city: 'Pune',
        locality: 'Kothrud',
        exactAddress: 'Plot 12, Karve Road, Kothrud',
        consentAccepted: true,
      },
    });
    assert.equal(createProp.status, 201);

    // Logout clears session
    const logoutRes = await ownerClient.request('POST', '/auth/logout', { body: {} });
    assert.equal(logoutRes.status, 200);
    const meAfterLogout = await ownerClient.request('GET', '/auth/me');
    assert.equal(meAfterLogout.status, 401);

    // Login with mobile number (+91 format)
    const mobileLogin = await ownerClient.request('POST', '/auth/login', {
      body: { identifier: '+91 98765 00020', password: 'password123' },
    });
    assert.equal(mobileLogin.status, 200);

    // Register broker as well
    const brokerClient = new CookieClient(baseUrl);
    const brokerToken = await verifyPhoneWithOtp(brokerClient, '9876500030', 'register');
    const brokerReg = await brokerClient.request('POST', '/auth/register', {
      body: {
        name: 'Bina Broker',
        email: 'broker@uniihub.test',
        phone: '9876500030',
        password: 'password123',
        role: 'broker',
        phoneVerificationToken: brokerToken,
      },
    });
    assert.equal(brokerReg.status, 201);
    assert.deepEqual(brokerReg.json.data.user.roles, ['broker']);
  });

  it('resets forgotten password by mobile OTP and rejects blocked accounts', async () => {
    const client = new CookieClient(baseUrl);

    const unknownReset = await client.request('POST', '/auth/otp/send', {
      body: { phone: '9999911111', purpose: 'reset_password' },
    });
    assert.equal(unknownReset.status, 404);

    const resetToken = await verifyPhoneWithOtp(client, '9876500010', 'reset_password');
    const resetRes = await client.request('POST', '/auth/password/reset', {
      body: {
        phone: '9876500010',
        verificationToken: resetToken,
        newPassword: 'newpassword456',
      },
    });
    assert.equal(resetRes.status, 200);

    // Old password rejected, new password works
    const oldLogin = await client.request('POST', '/auth/login', {
      body: { identifier: 'uma@uniihub.test', password: 'password123' },
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await client.request('POST', '/auth/login', {
      body: { identifier: 'uma@uniihub.test', password: 'newpassword456' },
    });
    assert.equal(newLogin.status, 200);

    // Blocking account denies session and login
    await User.updateOne(
      { email: 'uma@uniihub.test' },
      { $set: { isBlocked: true, blockedReason: 'Policy violation' } },
    );
    const blockedMe = await client.request('GET', '/auth/me');
    assert.equal(blockedMe.status, 403);

    await User.updateOne(
      { email: 'uma@uniihub.test' },
      { $set: { isBlocked: false, blockedReason: '' } },
    );
  });

  it('saves role-specific preferences and editable profile (including OTP mobile change)', async () => {
    const userClient = new CookieClient(baseUrl);
    await userClient.request('POST', '/auth/login', {
      body: { identifier: 'uma@uniihub.test', password: 'newpassword456' },
    });

    // Reject broker preferences on a user-only account
    const wrongRolePrefs = await userClient.request('PATCH', '/users/me/preferences', {
      body: { broker: { agencyName: 'Not A Broker' } },
    });
    assert.equal(wrongRolePrefs.status, 400);

    // Reject inverted budget range
    const badBudget = await userClient.request('PATCH', '/users/me/preferences', {
      body: { user: { budgetMin: 50000, budgetMax: 10000 } },
    });
    assert.equal(badBudget.status, 400);

    // Valid user preferences
    const savedUserPrefs = await userClient.request('PATCH', '/users/me/preferences', {
      body: {
        user: {
          intent: 'rent',
          preferredCities: ['Pune', 'Mumbai'],
          preferredLocalities: ['Baner'],
          propertyTypes: ['apartment'],
          budgetMin: 15000,
          budgetMax: 35000,
          furnishing: 'semi_furnished',
          alertFrequency: 'instant',
        },
      },
    });
    assert.equal(savedUserPrefs.status, 200);
    assert.equal(savedUserPrefs.json.data.user.preferences.user.intent, 'rent');
    assert.ok(savedUserPrefs.json.data.user.preferences.completedAt);

    // Owner preferences
    const ownerClient = new CookieClient(baseUrl);
    await ownerClient.request('POST', '/auth/login', {
      body: { identifier: 'owner@uniihub.test', password: 'password123' },
    });
    const savedOwnerPrefs = await ownerClient.request('PATCH', '/users/me/preferences', {
      body: {
        owner: {
          propertyTypes: ['house', 'plot'],
          cities: ['Pune'],
          timeline: 'within_1_month',
          preferredContactWindow: 'evening',
        },
      },
    });
    assert.equal(savedOwnerPrefs.status, 200);
    assert.equal(savedOwnerPrefs.json.data.user.preferences.owner.timeline, 'within_1_month');

    // Broker preferences
    const brokerClient = new CookieClient(baseUrl);
    await brokerClient.request('POST', '/auth/login', {
      body: { identifier: 'broker@uniihub.test', password: 'password123' },
    });
    const savedBrokerPrefs = await brokerClient.request('PATCH', '/users/me/preferences', {
      body: {
        broker: {
          agencyName: 'Skyline Realty',
          reraNumber: 'A52100012345',
          operatingCities: ['Pune'],
          operatingLocalities: ['Kharadi', 'Viman Nagar'],
          specializations: ['apartment', 'commercial'],
          experienceYears: 8,
        },
      },
    });
    assert.equal(savedBrokerPrefs.status, 200);
    assert.equal(savedBrokerPrefs.json.data.user.preferences.broker.agencyName, 'Skyline Realty');

    // Editable profile + phone change guard
    const profileRes = await userClient.request('PATCH', '/users/me', {
      body: { name: 'Uma Sharma', city: 'Pune', bio: 'Looking for a 2BHK in Baner' },
    });
    assert.equal(profileRes.status, 200);
    assert.equal(profileRes.json.data.user.name, 'Uma Sharma');
    assert.equal(profileRes.json.data.user.city, 'Pune');

    const unverifiedPhoneChange = await userClient.request('PATCH', '/users/me', {
      body: { phone: '9876599999' },
    });
    assert.equal(unverifiedPhoneChange.status, 400);

    const changeToken = await verifyPhoneWithOtp(userClient, '9876599999', 'change_phone');
    const verifiedPhoneChange = await userClient.request('PATCH', '/users/me', {
      body: { phone: '9876599999', phoneVerificationToken: changeToken },
    });
    assert.equal(verifiedPhoneChange.status, 200);
    assert.equal(verifiedPhoneChange.json.data.user.phone, '9876599999');
  });

  it('supports Buyer, Tenant, Owner, and Rental Provider (Landlord) personas during registration', async () => {
    const tenantClient = new CookieClient(baseUrl);
    const tenantToken = await verifyPhoneWithOtp(tenantClient, '9876500041', 'register');

    // Mismatched persona/role rejected
    const badPersona = await tenantClient.request('POST', '/auth/register', {
      body: {
        name: 'Bad Persona',
        email: 'badpersona@uniihub.test',
        phone: '9876500041',
        password: 'password123',
        role: 'user',
        persona: 'landlord',
        phoneVerificationToken: tenantToken,
      },
    });
    assert.equal(badPersona.status, 400);

    // Valid Tenant registration
    const tenantReg = await tenantClient.request('POST', '/auth/register', {
      body: {
        name: 'Tina Tenant',
        email: 'tenant@uniihub.test',
        phone: '9876500041',
        password: 'password123',
        role: 'user',
        persona: 'tenant',
        phoneVerificationToken: tenantToken,
      },
    });
    assert.equal(tenantReg.status, 201);
    assert.equal(tenantReg.json.data.user.preferences.user.intent, 'rent');
    assert.equal(tenantReg.json.data.user.preferences.completedAt, null);

    // Valid Rental Provider / Landlord registration
    const landlordClient = new CookieClient(baseUrl);
    const landlordToken = await verifyPhoneWithOtp(landlordClient, '9876500042', 'register');
    const landlordReg = await landlordClient.request('POST', '/auth/register', {
      body: {
        name: 'Lalit Landlord',
        email: 'landlord@uniihub.test',
        phone: '9876500042',
        password: 'password123',
        role: 'owner',
        persona: 'landlord',
        phoneVerificationToken: landlordToken,
      },
    });
    assert.equal(landlordReg.status, 201);
    assert.deepEqual(landlordReg.json.data.user.roles, ['owner']);
    assert.equal(landlordReg.json.data.user.preferences.owner.providerMode, 'rent');
  });
});
