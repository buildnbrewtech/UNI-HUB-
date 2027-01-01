import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import {
  FILE_CATEGORIES,
  LEAD_KINDS,
  OTP_PURPOSES,
  PAYMENT_PURPOSES,
  PROPERTY_STATUS,
  ROLES,
  UNLOCK_TARGET_TYPES,
  VERIFICATION_STATUS,
} from '@uniihub/shared';

const mongoHost = process.env.TEST_MONGO_HOST || 'mongodb://127.0.0.1:27017';
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = `${mongoHost}/uniihub_test_email`;
process.env.JWT_SECRET = 'test-secret-email';
process.env.OTP_DEV_ECHO = 'true';
process.env.OTP_RESEND_COOLDOWN_SECONDS = '1';
process.env.CLIENT_ORIGIN = 'http://localhost:5173';
process.env.RAZORPAY_KEY_ID = '';
process.env.RAZORPAY_KEY_SECRET = '';
process.env.RAZORPAY_WEBHOOK_SECRET = '';
process.env.BREVO_API_KEY = '';
process.env.BREVO_SENDER_EMAIL = '';

const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { createApp } = await import('../src/app.js');
const { authService } = await import('../src/core/auth/auth.service.js');
const { User } = await import('../src/core/users/user.model.js');
const { FileAsset } = await import('../src/core/files/file.model.js');
const { emailService, getBrevoRuntimeConfig } = await import(
  '../src/core/notifications/index.js'
);

class TestClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }

  updateCookies(res) {
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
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
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  async req(method, path, body) {
    const headers = { Accept: 'application/json' };
    const cookie = this.cookieHeader();
    if (cookie) headers.Cookie = cookie;
    if (method !== 'GET' && this.cookies.get('uniihub_csrf')) {
      headers['X-CSRF-Token'] = this.cookies.get('uniihub_csrf');
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${this.baseUrl}/api/v1${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    this.updateCookies(res);
    const json = await res.json().catch(() => null);
    return { status: res.status, data: json?.data, body: json };
  }

  initCsrf() {
    return this.req('GET', '/auth/csrf');
  }
  post(p, b) {
    return this.req('POST', p, b);
  }
  patch(p, b) {
    return this.req('PATCH', p, b);
  }
}

let server;
let baseUrl;

async function registerVerifiedUser(client, { name, email, phone, password, role }) {
  const otpRes = await client.post('/auth/otp/send', {
    phone,
    email,
    purpose: OTP_PURPOSES.REGISTER,
  });
  assert.equal(otpRes.status, 200);
  const verifyRes = await client.post('/auth/otp/verify', {
    phone,
    purpose: OTP_PURPOSES.REGISTER,
    otp: otpRes.data.devOtp,
  });
  assert.equal(verifyRes.status, 200);
  const regRes = await client.post('/auth/register', {
    name,
    email,
    phone,
    password,
    role,
    phoneVerificationToken: verifyRes.data.verificationToken,
  });
  assert.equal(regRes.status, 201);
  return regRes.data.user;
}

describe('Phase 7 — Brevo Transactional Email Notification System', () => {
  before(async () => {
    await connectDB();
    await mongoose.connection.dropDatabase();
    const app = createApp();
    server = app.listen(0);
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDB();
    server?.close();
  });

  it('treats placeholder Brevo credentials as unconfigured and prevents duplicate sends', async () => {
    const prevKey = process.env.BREVO_API_KEY;
    const prevSender = process.env.BREVO_SENDER_EMAIL;
    process.env.BREVO_API_KEY = 'ADD_BREVO_API_KEY';
    process.env.BREVO_SENDER_EMAIL = 'ADD_VERIFIED_SENDER_EMAIL';

    const cfg = getBrevoRuntimeConfig();
    assert.equal(cfg.enabled, false);

    emailService.clearDedupeCacheForTests();
    emailService.clearSentTestEmails();

    const first = await emailService.sendTemplateEmail({
      toEmail: 'buyer.test@uniihub.local',
      toName: 'Buyer Test',
      template: 'auth_otp',
      variables: { name: 'Buyer Test', otp: '123456', purpose: 'login', expiresInSeconds: 300 },
      dedupeKey: 'test:dedupe:1',
    });
    assert.equal(first.delivered, true);
    assert.equal(first.mode, 'mock_dev');

    const second = await emailService.sendTemplateEmail({
      toEmail: 'buyer.test@uniihub.local',
      toName: 'Buyer Test',
      template: 'auth_otp',
      variables: { name: 'Buyer Test', otp: '123456', purpose: 'login', expiresInSeconds: 300 },
      dedupeKey: 'test:dedupe:1',
    });
    assert.equal(second.delivered, false);
    assert.equal(second.duplicatePrevented, true);

    const captured = emailService.getSentTestEmails();
    assert.equal(captured.length, 1);
    assert.ok(captured[0].html.includes('#181916'));
    assert.ok(captured[0].html.includes('#AD721F'));
    assert.ok(captured[0].html.includes('#EFDAB6'));

    process.env.BREVO_API_KEY = prevKey || '';
    process.env.BREVO_SENDER_EMAIL = prevSender || '';
  });

  it('handles Brevo HTTP errors and network failures gracefully without throwing', async () => {
    const prevKey = process.env.BREVO_API_KEY;
    const prevSender = process.env.BREVO_SENDER_EMAIL;
    process.env.BREVO_API_KEY = 'xkeysib-test-non-real-key';
    process.env.BREVO_SENDER_EMAIL = 'noreply@uniihub.example';
    emailService.clearDedupeCacheForTests();

    const failHttp = await emailService.sendTemplateEmailSafe({
      toEmail: 'fail@uniihub.local',
      template: 'auth_verified_security',
      variables: { name: 'Fail Case', heading: 'Test', message: 'Testing HTTP 500' },
      fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({ message: 'err' }) }),
    });
    assert.equal(failHttp.delivered, false);
    assert.equal(failHttp.mode, 'brevo');
    assert.equal(failHttp.status, 500);

    const failNet = await emailService.sendTemplateEmailSafe({
      toEmail: 'net@uniihub.local',
      template: 'auth_verified_security',
      variables: { name: 'Net Case', heading: 'Test', message: 'Testing network throw' },
      fetchImpl: async () => {
        throw new Error('ECONNREFUSED');
      },
    });
    assert.equal(failNet.delivered, false);
    assert.equal(failNet.reason, 'network_error');

    process.env.BREVO_API_KEY = prevKey || '';
    process.env.BREVO_SENDER_EMAIL = prevSender || '';
  });

  it('delivers auth OTP, broker verification, property, enquiry, payment & refund emails end-to-end', async () => {
    emailService.clearDedupeCacheForTests();
    emailService.clearSentTestEmails();

    await User.create({
      name: 'Email Admin',
      email: 'email.admin@uniihub.local',
      phone: '9111100001',
      mobileVerified: true,
      passwordHash: await authService.hashPassword('AdminPass@123'),
      roles: [ROLES.ADMIN],
    });
    const adminClient = new TestClient(baseUrl);
    await adminClient.initCsrf();
    const adminLogin = await adminClient.post('/auth/login', {
      identifier: 'email.admin@uniihub.local',
      password: 'AdminPass@123',
    });
    assert.equal(adminLogin.status, 200);

    const brokerClient = new TestClient(baseUrl);
    await brokerClient.initCsrf();
    const broker = await registerVerifiedUser(brokerClient, {
      name: 'Email Broker',
      email: 'email.broker@uniihub.local',
      phone: '9111100002',
      password: 'BrokerPass@123',
      role: ROLES.BROKER,
    });

    const buyerClient = new TestClient(baseUrl);
    await buyerClient.initCsrf();
    await registerVerifiedUser(buyerClient, {
      name: 'Email Buyer',
      email: 'email.buyer@uniihub.local',
      phone: '9111100003',
      password: 'BuyerPass@123',
      role: ROLES.USER,
    });

    // Broker verification submission & admin approval
    const idAsset = await FileAsset.create({
      uploader: broker.id,
      category: FILE_CATEGORIES.IDENTITY_DOC,
      visibility: 'private',
      originalName: 'broker-id.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1024,
      provider: 'private_local',
      storageKey: 'test-broker-id.pdf',
    });
    const subIdRes = await brokerClient.post('/verification/identity', { fileId: idAsset.id });
    assert.equal(subIdRes.status, 200);

    const appIdRes = await adminClient.patch(`/verification/admin/users/${broker.id}/identity`, {
      status: VERIFICATION_STATUS.VERIFIED,
      note: 'Clear KYC',
    });
    assert.equal(appIdRes.status, 200);

    // Property create (pending) -> Admin approve (live)
    const propRes = await brokerClient.post('/properties', {
      title: 'Email Test 3 BHK Flat',
      description: 'Spacious east-facing flat for email notification test.',
      type: 'apartment',
      listingType: 'sale',
      price: 6500000,
      city: 'Nagpur',
      locality: 'Manish Nagar',
      exactAddress: 'Flat 101, Email Test Residency, Nagpur',
      area: 1400,
      bedrooms: 3,
      bathrooms: 2,
      furnishing: 'semi_furnished',
      consentAccepted: true,
      submit: true,
    });
    assert.equal(propRes.status, 201);
    const propId = propRes.data.id;

    const approvePropRes = await adminClient.patch(`/properties/${propId}/status`, {
      status: PROPERTY_STATUS.LIVE,
    });
    assert.equal(approvePropRes.status, 200);

    // Buyer enquiry
    const enqRes = await buyerClient.post(`/properties/${propId}/enquiries`, {
      kind: LEAD_KINDS.ENQUIRY,
      message: 'Is covered parking included?',
    });
    assert.equal(enqRes.status, 201);

    // Payment unlock + refund
    const orderRes = await buyerClient.post('/payments/orders', {
      purpose: PAYMENT_PURPOSES.CONTACT_UNLOCK,
      targetType: UNLOCK_TARGET_TYPES.PROPERTY,
      targetId: propId,
      buyerConsent: true,
    });
    assert.equal(orderRes.status, 201);

    const simRes = await buyerClient.post('/payments/dev-simulate', {
      razorpayOrderId: orderRes.data.checkout.razorpayOrderId,
    });
    assert.equal(simRes.status, 200);

    const verRes = await buyerClient.post('/payments/verify', simRes.data);
    assert.equal(verRes.status, 200);
    assert.equal(verRes.data.granted, true);

    const refRes = await adminClient.post(`/payments/admin/orders/${orderRes.data.order.id}/refund`, {
      reason: 'QA refund email check',
    });
    assert.equal(refRes.status, 200);

    const sent = emailService.getSentTestEmails();
    const templates = new Set(sent.map((e) => e.template));
    assert.ok(templates.has('auth_otp'), 'Expected auth_otp email');
    assert.ok(templates.has('auth_verified_security'), 'Expected auth_verified_security email');
    assert.ok(templates.has('verification_status'), 'Expected verification_status email');
    assert.ok(templates.has('property_status'), 'Expected property_status email');
    assert.ok(templates.has('property_enquiry'), 'Expected property_enquiry email');
    assert.ok(templates.has('payment_status'), 'Expected payment_status email');

    // Ensure enquiry email to broker did NOT leak buyer phone number
    const enqEmail = sent.find((e) => e.template === 'property_enquiry');
    assert.ok(enqEmail);
    assert.equal(enqEmail.html.includes('9111100003'), false);
  });
});
