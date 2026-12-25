import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import {
  PAYMENT_PURPOSES,
  PLAN_TIERS,
  PROPERTY_STATUS,
  ROLES,
  UNLOCK_TARGET_TYPES,
} from '@uniihub/shared';

const RZP_KEY_ID = 'rzp_test_mock_key_id';
const RZP_KEY_SECRET = 'rzp_test_mock_key_secret';
const RZP_WEBHOOK_SECRET = 'rzp_test_mock_webhook_secret';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-phase4-payments';
process.env.OTP_DEV_ECHO = 'true';
process.env.OTP_RESEND_COOLDOWN_SECONDS = '1';
process.env.CLIENT_ORIGIN = 'http://localhost:5173';
process.env.GST_RATE_PERCENT = '0';
process.env.RAZORPAY_KEY_ID = RZP_KEY_ID;
process.env.RAZORPAY_KEY_SECRET = RZP_KEY_SECRET;
process.env.RAZORPAY_WEBHOOK_SECRET = RZP_WEBHOOK_SECRET;

const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { createApp } = await import('../src/app.js');
const { authService } = await import('../src/core/auth/auth.service.js');
const { signCheckoutHmac, signWebhookHmac } = await import(
  '../src/core/payments/razorpay.adapter.js'
);
const { User } = await import('../src/core/users/user.model.js');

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
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  async ensureCsrf() {
    if (!this.cookies.has('uniihub_csrf')) {
      await this.request('GET', '/auth/csrf');
    }
    return this.cookies.get('uniihub_csrf');
  }

  async request(method, urlPath, { body } = {}) {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      await this.ensureCsrf();
    }
    const headers = { Accept: 'application/json' };
    const cookie = this.cookieHeader();
    if (cookie) headers.Cookie = cookie;
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      headers['X-CSRF-Token'] = this.cookies.get('uniihub_csrf');
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    const res = await fetch(`${this.baseUrl}${urlPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    this.updateCookies(res);
    return { status: res.status, json: await res.json().catch(() => null) };
  }
}

describe('Phase 4 — Razorpay (Orders, Signatures, Webhooks, Refunds) & Contact/Map Protection', () => {
  let server;
  let baseUrl;
  let rzpMockServer;
  const rzpOrders = new Map();
  const rzpPayments = new Map();
  const rzpRefunds = new Map();

  let adminClient;
  let sellerClient;
  let buyer1Client;
  let buyer2Client;

  async function registerViaOtp(client, { name, email, phone, role }) {
    const otpSend = await client.request('POST', '/auth/otp/send', {
      body: { phone, purpose: 'register' },
    });
    assert.equal(otpSend.status, 200);
    const otpVerify = await client.request('POST', '/auth/otp/verify', {
      body: { phone, purpose: 'register', otp: otpSend.json.data.devOtp },
    });
    assert.equal(otpVerify.status, 200);
    const reg = await client.request('POST', '/auth/register', {
      body: {
        name,
        email,
        phone,
        password: 'password123',
        role,
        phoneVerificationToken: otpVerify.json.data.verificationToken,
      },
    });
    assert.equal(reg.status, 201);
    return reg.json.data.user;
  }

  async function postRawWebhook(rawPayloadStr, { signature, eventId } = {}) {
    const rawBuf = Buffer.from(rawPayloadStr, 'utf8');
    const sig = signature ?? signWebhookHmac(rawBuf, RZP_WEBHOOK_SECRET);
    const res = await fetch(`${baseUrl}/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Razorpay-Signature': sig,
        ...(eventId && { 'X-Razorpay-Event-Id': eventId }),
      },
      body: rawBuf,
    });
    return { status: res.status, json: await res.json().catch(() => null) };
  }

  before(async () => {
    // Start local HTTP mock of Razorpay v1 REST API verifying Basic Auth
    const expectedBasic = `Basic ${Buffer.from(`${RZP_KEY_ID}:${RZP_KEY_SECRET}`).toString('base64')}`;
    rzpMockServer = http.createServer((req, res) => {
      if (req.headers.authorization !== expectedBasic) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { description: 'Unauthorized Razorpay API key' } }));
        return;
      }

      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};

        if (req.method === 'POST' && req.url === '/v1/orders') {
          const id = `order_mock_${crypto.randomBytes(6).toString('hex')}`;
          const ord = {
            id,
            entity: 'order',
            amount: body.amount,
            currency: body.currency || 'INR',
            receipt: body.receipt,
            notes: body.notes || {},
            status: 'created',
          };
          rzpOrders.set(id, ord);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(ord));
          return;
        }

        const refundMatch = req.url.match(/^\/v1\/payments\/([^/]+)\/refund$/);
        if (req.method === 'POST' && refundMatch) {
          const payId = decodeURIComponent(refundMatch[1]);
          const pay = rzpPayments.get(payId);
          if (!pay) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: { description: 'Payment not found' } }));
            return;
          }
          const rfnd = {
            id: `rfnd_mock_${crypto.randomBytes(6).toString('hex')}`,
            entity: 'refund',
            payment_id: payId,
            amount: body.amount,
            currency: 'INR',
            status: 'processed',
          };
          rzpRefunds.set(rfnd.id, rfnd);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(rfnd));
          return;
        }

        const payMatch = req.url.match(/^\/v1\/payments\/([^/]+)$/);
        if (req.method === 'GET' && payMatch) {
          const payId = decodeURIComponent(payMatch[1]);
          const pay = rzpPayments.get(payId);
          if (!pay) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: { description: 'Payment not found' } }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(pay));
          return;
        }

        res.writeHead(404);
        res.end();
      });
    });

    await new Promise((resolve) => rzpMockServer.listen(0, '127.0.0.1', resolve));
    process.env.RAZORPAY_API_BASE_URL = `http://127.0.0.1:${rzpMockServer.address().port}/v1`;

    const host = process.env.TEST_MONGO_HOST || 'mongodb://127.0.0.1:27017';
    const uri = process.env.TEST_MONGODB_URI_P4 || `${host}/uniihub_test_p4`;
    await connectDB(uri);
    await mongoose.connection.db.dropDatabase();

    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    await User.create({
      name: 'Payments Admin',
      email: 'admin@p4.test',
      phone: '9000000044',
      mobileVerified: true,
      passwordHash: await authService.hashPassword('adminpass123'),
      roles: [ROLES.ADMIN],
    });

    adminClient = new TestClient(baseUrl);
    await adminClient.request('POST', '/auth/login', {
      body: { identifier: 'admin@p4.test', password: 'adminpass123' },
    });

    sellerClient = new TestClient(baseUrl);
    await registerViaOtp(sellerClient, {
      name: 'Vikram Seller',
      email: 'vikram@p4.test',
      phone: '9666611111',
      role: ROLES.OWNER,
    });

    buyer1Client = new TestClient(baseUrl);
    await registerViaOtp(buyer1Client, {
      name: 'Asha Buyer',
      email: 'asha@p4.test',
      phone: '9666622222',
      role: ROLES.USER,
    });

    buyer2Client = new TestClient(baseUrl);
    await registerViaOtp(buyer2Client, {
      name: 'Rohan Buyer',
      email: 'rohan@p4.test',
      phone: '9666633333',
      role: ROLES.USER,
    });
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.db.dropDatabase();
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    if (rzpMockServer) await new Promise((resolve) => rzpMockServer.close(resolve));
    await disconnectDB();
  });

  let propA;
  let propB;
  let buyer1UnlockOrderId;

  it('sets all amounts on server with configurable GST (default 0) and blocks ineligible unlock targets', async () => {
    const pricing0 = await buyer1Client.request('GET', '/payments/pricing');
    assert.equal(pricing0.status, 200);
    assert.equal(pricing0.json.data.gstRatePercent, 0);
    assert.equal(pricing0.json.data.contactUnlock.totalPaise, 19900);
    assert.equal(pricing0.json.data.premiumPlan.totalPaise, 99900);
    assert.ok(pricing0.json.data.refundTerms.length >= 4);

    // Switch GST to 18% and verify server computes GST dynamically
    process.env.GST_RATE_PERCENT = '18';
    const pricing18 = await buyer1Client.request('GET', '/payments/pricing');
    assert.equal(pricing18.json.data.contactUnlock.totalPaise, 23482);
    assert.equal(pricing18.json.data.premiumPlan.totalPaise, 117882);
    process.env.GST_RATE_PERCENT = '0';

    // Seller creates Property A and Property B
    const createA = await sellerClient.request('POST', '/properties', {
      body: {
        title: 'Luxury 3BHK Penthouse',
        description: 'Top-floor corner penthouse with private terrace garden.',
        type: 'apartment',
        listingType: 'sale',
        price: 12_500_000,
        city: 'Pune',
        locality: 'Koregaon Park',
        exactAddress: 'Penthouse 1201, Riverdale Suites, Lane 7',
        coordinates: { lat: 18.5362, lng: 73.894 },
        area: 1850,
        bedrooms: 3,
        consentAccepted: true,
      },
    });
    assert.equal(createA.status, 201);
    propA = createA.json.data;

    // Unlock on PENDING listing must be blocked
    const pendingUnlock = await buyer1Client.request('POST', '/payments/orders', {
      body: {
        purpose: PAYMENT_PURPOSES.CONTACT_UNLOCK,
        targetType: UNLOCK_TARGET_TYPES.PROPERTY,
        targetId: propA.id,
        buyerConsent: true,
      },
    });
    assert.equal(pendingUnlock.status, 400);

    // Approve Prop A -> LIVE
    await adminClient.request('PATCH', `/properties/${propA.id}/status`, {
      body: { status: PROPERTY_STATUS.LIVE },
    });

    // Missing buyer consent must be blocked
    const noConsent = await buyer1Client.request('POST', '/payments/orders', {
      body: {
        purpose: PAYMENT_PURPOSES.CONTACT_UNLOCK,
        targetId: propA.id,
        buyerConsent: false,
      },
    });
    assert.equal(noConsent.status, 400);

    // Seller trying to unlock own listing must be blocked
    const selfUnlock = await sellerClient.request('POST', '/payments/orders', {
      body: {
        purpose: PAYMENT_PURPOSES.CONTACT_UNLOCK,
        targetId: propA.id,
        buyerConsent: true,
      },
    });
    assert.equal(selfUnlock.status, 400);

    // Create Prop B -> approve -> mark SOLD -> verify sold listing blocks unlock
    const createB = await sellerClient.request('POST', '/properties', {
      body: {
        title: 'Garden View 2BHK Flat',
        description: 'Peaceful two-bedroom home facing central park.',
        type: 'apartment',
        listingType: 'sale',
        price: 7_200_000,
        city: 'Pune',
        locality: 'Aundh',
        exactAddress: 'Flat 304, Green Acres, ITI Road',
        coordinates: { lat: 18.558, lng: 73.807 },
        area: 1120,
        bedrooms: 2,
        consentAccepted: true,
      },
    });
    propB = createB.json.data;
    await adminClient.request('PATCH', `/properties/${propB.id}/status`, {
      body: { status: PROPERTY_STATUS.LIVE },
    });
    await sellerClient.request('PATCH', `/properties/${propB.id}/seller-status`, {
      body: { status: PROPERTY_STATUS.ON_HOLD },
    });

    const holdUnlock = await buyer1Client.request('POST', '/payments/orders', {
      body: {
        purpose: PAYMENT_PURPOSES.CONTACT_UNLOCK,
        targetId: propB.id,
        buyerConsent: true,
      },
    });
    assert.equal(holdUnlock.status, 400, 'On-hold listing must block unlock');

    // Resume Prop B back to LIVE for mid-payment unavailability test
    await sellerClient.request('PATCH', `/properties/${propB.id}/seller-status`, {
      body: { status: PROPERTY_STATUS.LIVE },
    });
  });

  it('verifies signatures, rejects authorized/mismatched payments, unlocks contacts+coords to both sides once captured, and blocks double payment', async () => {
    // Before payment: zero contacts, exactAddress, or coordinates on detail or share link
    const beforeDetail = await buyer1Client.request('GET', `/properties/${propA.id}`);
    assert.equal(beforeDetail.status, 200);
    assert.equal(beforeDetail.json.data.contactUnlocked, false);
    assert.equal(beforeDetail.json.data.exactAddress, undefined);
    assert.equal(beforeDetail.json.data.coordinates, undefined);
    assert.equal(beforeDetail.json.data.sellerContact, undefined);

    const beforeShare = await buyer1Client.request('GET', `/properties/share/${propA.shareSlug}`);
    assert.equal(beforeShare.json.data.exactAddress, undefined);
    assert.equal(beforeShare.json.data.coordinates, undefined);

    // Client tries to spoof amount=1; server must ignore and set 19900 paise
    const orderRes = await buyer1Client.request('POST', '/payments/orders', {
      body: {
        purpose: PAYMENT_PURPOSES.CONTACT_UNLOCK,
        targetType: UNLOCK_TARGET_TYPES.PROPERTY,
        targetId: propA.id,
        buyerConsent: true,
        amount: 1,
        totalPaise: 1,
      },
    });
    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.json.data.order.totalPaise, 19900);
    assert.equal(orderRes.json.data.checkout.providerMode, 'razorpay');
    buyer1UnlockOrderId = orderRes.json.data.order.id;
    const rzpOrdId = orderRes.json.data.order.razorpayOrderId;

    // 1. Tampered checkout signature must be rejected
    const badSig = await buyer1Client.request('POST', '/payments/verify', {
      body: {
        razorpayOrderId: rzpOrdId,
        razorpayPaymentId: 'pay_mock_1',
        razorpaySignature: 'a'.repeat(64),
      },
    });
    assert.equal(badSig.status, 400);

    // 2. Payment in 'authorized' (not 'captured') status must NOT grant access
    rzpPayments.set('pay_mock_auth_only', {
      id: 'pay_mock_auth_only',
      order_id: rzpOrdId,
      amount: 19900,
      currency: 'INR',
      status: 'authorized',
    });
    const authOnlyRes = await buyer1Client.request('POST', '/payments/verify', {
      body: {
        razorpayOrderId: rzpOrdId,
        razorpayPaymentId: 'pay_mock_auth_only',
        razorpaySignature: signCheckoutHmac(rzpOrdId, 'pay_mock_auth_only', RZP_KEY_SECRET),
      },
    });
    assert.equal(authOnlyRes.status, 400);

    // 3. Valid CAPTURED payment matching order & amount grants access once
    rzpPayments.set('pay_mock_captured_1', {
      id: 'pay_mock_captured_1',
      order_id: rzpOrdId,
      amount: 19900,
      currency: 'INR',
      status: 'captured',
    });
    const verifyOk = await buyer1Client.request('POST', '/payments/verify', {
      body: {
        razorpayOrderId: rzpOrdId,
        razorpayPaymentId: 'pay_mock_captured_1',
        razorpaySignature: signCheckoutHmac(rzpOrdId, 'pay_mock_captured_1', RZP_KEY_SECRET),
      },
    });
    assert.equal(verifyOk.status, 200);
    assert.equal(verifyOk.json.data.granted, true);

    // Buyer 1 now sees exactAddress, coordinates, and sellerContact on detail AND share link
    const afterDetail = await buyer1Client.request('GET', `/properties/${propA.id}`);
    assert.equal(afterDetail.json.data.contactUnlocked, true);
    assert.equal(afterDetail.json.data.exactAddress, 'Penthouse 1201, Riverdale Suites, Lane 7');
    assert.deepEqual(afterDetail.json.data.coordinates, { lat: 18.5362, lng: 73.894 });
    assert.equal(afterDetail.json.data.sellerContact.phone, '9666611111');
    assert.equal(afterDetail.json.data.sellerContact.name, 'Vikram Seller');

    const afterShare = await buyer1Client.request('GET', `/properties/share/${propA.shareSlug}`);
    assert.equal(afterShare.json.data.contactUnlocked, true);
    assert.equal(afterShare.json.data.exactAddress, 'Penthouse 1201, Riverdale Suites, Lane 7');

    // Unpaid Buyer 2 on the exact same share link still sees ZERO contacts/coordinates/exactAddress
    const buyer2Share = await buyer2Client.request('GET', `/properties/share/${propA.shareSlug}`);
    assert.equal(buyer2Share.json.data.contactUnlocked, false);
    assert.equal(buyer2Share.json.data.exactAddress, undefined);
    assert.equal(buyer2Share.json.data.coordinates, undefined);
    assert.equal(buyer2Share.json.data.sellerContact, undefined);

    // Seller automatically sees Buyer 1's contact details in received leads ("Visible to both")
    const sellerLeads = await sellerClient.request('GET', '/leads/received');
    assert.equal(sellerLeads.status, 200);
    const unlockedLead = sellerLeads.json.data.find((l) => l.property.id === propA.id);
    assert.ok(unlockedLead);
    assert.equal(unlockedLead.contactUnlocked, true);
    assert.equal(unlockedLead.buyerContact.phone, '9666622222');
    assert.equal(unlockedLead.buyerContact.name, 'Asha Buyer');

    // Double payment attempt for already-unlocked listing is rejected with 409
    const doubleOrder = await buyer1Client.request('POST', '/payments/orders', {
      body: {
        purpose: PAYMENT_PURPOSES.CONTACT_UNLOCK,
        targetId: propA.id,
        buyerConsent: true,
      },
    });
    assert.equal(doubleOrder.status, 409);

    // Duplicate webhook delivery for the same captured payment is idempotent
    const webhookBody = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: rzpPayments.get('pay_mock_captured_1'),
        },
      },
    });
    const whDup = await postRawWebhook(webhookBody, { eventId: 'evt_unlock_1' });
    assert.equal(whDup.status, 200);
    assert.equal(whDup.json.data.alreadyProcessed, true);
  });

  it('flags refund and does NOT reveal contacts if listing becomes unavailable during payment, and rejects tampered raw-body webhooks', async () => {
    // Buyer 2 starts unlock order on LIVE Prop B
    const ordB = await buyer2Client.request('POST', '/payments/orders', {
      body: {
        purpose: PAYMENT_PURPOSES.CONTACT_UNLOCK,
        targetId: propB.id,
        buyerConsent: true,
      },
    });
    assert.equal(ordB.status, 201);
    const rzpOrdB = ordB.json.data.order.razorpayOrderId;

    // Mid-payment: Seller marks Prop B SOLD before payment capture arrives!
    const markSold = await sellerClient.request('PATCH', `/properties/${propB.id}/seller-status`, {
      body: { status: PROPERTY_STATUS.SOLD },
    });
    assert.equal(markSold.status, 200);

    const payB = {
      id: 'pay_mock_mid_sold',
      order_id: rzpOrdB,
      amount: 19900,
      currency: 'INR',
      status: 'captured',
    };
    rzpPayments.set(payB.id, payB);

    const rawJson = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: payB } },
    });

    // Tampered raw body (whitespace change without re-signing) must fail raw-body HMAC verification
    const validSigForOriginal = signWebhookHmac(Buffer.from(rawJson, 'utf8'), RZP_WEBHOOK_SECRET);
    const tamperedWebhook = await postRawWebhook(`${rawJson} `, {
      signature: validSigForOriginal,
    });
    assert.equal(tamperedWebhook.status, 400);

    // Authentic raw-body webhook captures payment, sees Prop B is SOLD, flags refund, and denies unlock!
    const whCapture = await postRawWebhook(rawJson, { eventId: 'evt_mid_sold_1' });
    assert.equal(whCapture.status, 200);
    assert.equal(whCapture.json.data.granted, false);
    assert.equal(whCapture.json.data.refundFlagged, true);

    // Buyer 2 must NOT see Prop B contacts or exact address anywhere
    const b2Detail = await buyer2Client.request('GET', `/properties/${propB.id}`);
    assert.equal(b2Detail.status, 404);
    const b2Leads = await buyer2Client.request('GET', '/leads/mine');
    assert.equal(b2Leads.json.data.length, 0);

    // Admin sees the flagged order in the refund queue
    const flaggedQueue = await adminClient.request(
      'GET',
      '/payments/admin/orders?refundFlagged=true',
    );
    assert.equal(flaggedQueue.status, 200);
    assert.ok(flaggedQueue.json.data.some((o) => o.razorpayOrderId === rzpOrdB));
  });

  it('generates receipts, removes unlock access on full refund, stacks +30 days on early Premium renewal, and revokes days on refund', async () => {
    // 1. Buyer 1 views receipt; Buyer 2 is forbidden from viewing Buyer 1's receipt
    const rcpt = await buyer1Client.request('GET', `/payments/${buyer1UnlockOrderId}/receipt`);
    assert.equal(rcpt.status, 200);
    assert.match(rcpt.json.data.receiptNumber, /^UH-\d{8}-/);
    assert.equal(rcpt.json.data.totalInr, 199);

    const forbiddenRcpt = await buyer2Client.request(
      'GET',
      `/payments/${buyer1UnlockOrderId}/receipt`,
    );
    assert.equal(forbiddenRcpt.status, 403);

    // 2. Admin processes FULL refund on Buyer 1's unlock -> access removed on both sides!
    const refundUnlock = await adminClient.request(
      'POST',
      `/payments/admin/orders/${buyer1UnlockOrderId}/refund`,
      { body: { reason: 'Customer refund request approved' } },
    );
    assert.equal(refundUnlock.status, 200);
    assert.equal(refundUnlock.json.data.order.status, 'refunded');
    assert.equal(refundUnlock.json.data.order.fulfillmentStatus, 'revoked');

    const detailAfterRefund = await buyer1Client.request('GET', `/properties/${propA.id}`);
    assert.equal(detailAfterRefund.json.data.contactUnlocked, false);
    assert.equal(detailAfterRefund.json.data.exactAddress, undefined);
    assert.equal(detailAfterRefund.json.data.coordinates, undefined);
    assert.equal(detailAfterRefund.json.data.sellerContact, undefined);

    const sellerLeadsAfterRefund = await sellerClient.request('GET', '/leads/received');
    const leadAfterRefund = sellerLeadsAfterRefund.json.data.find(
      (l) => l.property.id === propA.id,
    );
    assert.equal(leadAfterRefund.contactUnlocked, false);
    assert.equal(leadAfterRefund.buyerContact, undefined);

    // 3. Seller buys Premium (30 days), then renews early (+30 days = ~60 days total)
    const premOrd1 = await sellerClient.request('POST', '/payments/orders', {
      body: { purpose: PAYMENT_PURPOSES.PREMIUM_PLAN },
    });
    assert.equal(premOrd1.status, 201);
    assert.equal(premOrd1.json.data.order.totalPaise, 99900);
    const rzpPrem1 = premOrd1.json.data.order.razorpayOrderId;

    const payPrem1 = {
      id: 'pay_mock_prem_1',
      order_id: rzpPrem1,
      amount: 99900,
      currency: 'INR',
      status: 'captured',
    };
    rzpPayments.set(payPrem1.id, payPrem1);

    const whPrem1 = await postRawWebhook(
      JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: payPrem1 } } }),
      { eventId: 'evt_prem_1' },
    );
    assert.equal(whPrem1.status, 200);
    assert.equal(whPrem1.json.data.granted, true);
    const firstExpiryMs = new Date(whPrem1.json.data.expiresAt).getTime();

    // Replay same webhook -> must NOT add another 30 days!
    await postRawWebhook(
      JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: payPrem1 } } }),
      { eventId: 'evt_prem_1_retry' },
    );
    const usage1 = await sellerClient.request('GET', '/properties/seller/plan-usage');
    assert.equal(new Date(usage1.json.data.subscription.expiresAt).getTime(), firstExpiryMs);

    // Early renewal while active -> adds +30 days onto firstExpiryMs!
    const premOrd2 = await sellerClient.request('POST', '/payments/orders', {
      body: { purpose: PAYMENT_PURPOSES.PREMIUM_PLAN },
    });
    const rzpPrem2 = premOrd2.json.data.order.razorpayOrderId;
    const payPrem2 = {
      id: 'pay_mock_prem_2',
      order_id: rzpPrem2,
      amount: 99900,
      currency: 'INR',
      status: 'captured',
    };
    rzpPayments.set(payPrem2.id, payPrem2);

    const verifyPrem2 = await sellerClient.request('POST', '/payments/verify', {
      body: {
        razorpayOrderId: rzpPrem2,
        razorpayPaymentId: payPrem2.id,
        razorpaySignature: signCheckoutHmac(rzpPrem2, payPrem2.id, RZP_KEY_SECRET),
      },
    });
    assert.equal(verifyPrem2.status, 200);
    assert.equal(verifyPrem2.json.data.wasEarlyRenewal, true);
    const secondExpiryMs = new Date(verifyPrem2.json.data.expiresAt).getTime();
    assert.equal(
      Math.round((secondExpiryMs - firstExpiryMs) / 86400_000),
      30,
      'Early renewal must add exactly 30 days',
    );

    // Webhook refund.processed on renewal #2 subtracts 30 days; Admin full refund on #1 reverts to Free
    const whRefund2 = await postRawWebhook(
      JSON.stringify({
        event: 'refund.processed',
        payload: {
          refund: {
            entity: {
              id: 'rfnd_webhook_prem2',
              payment_id: payPrem2.id,
              amount: 99900,
            },
          },
        },
      }),
      { eventId: 'evt_rfnd_prem2' },
    );
    assert.equal(whRefund2.status, 200);

    const usageAfterRfnd2 = await sellerClient.request('GET', '/properties/seller/plan-usage');
    assert.equal(usageAfterRfnd2.json.data.effectiveTier, PLAN_TIERS.PREMIUM);
    assert.equal(
      new Date(usageAfterRfnd2.json.data.subscription.expiresAt).getTime(),
      firstExpiryMs,
    );

    const adminRfnd1 = await adminClient.request(
      'POST',
      `/payments/admin/orders/${premOrd1.json.data.order.id}/refund`,
      { body: { reason: 'Full refund of initial Premium order' } },
    );
    assert.equal(adminRfnd1.status, 200);

    const usageAfterFullRevert = await sellerClient.request(
      'GET',
      '/properties/seller/plan-usage',
    );
    assert.equal(usageAfterFullRevert.json.data.effectiveTier, PLAN_TIERS.FREE);
  });
});
