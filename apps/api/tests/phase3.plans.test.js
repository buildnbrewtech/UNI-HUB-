import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { PLAN_TIERS, PROPERTY_STATUS, ROLES } from '@uniihub/shared';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-phase3-plans';
process.env.OTP_DEV_ECHO = 'true';
process.env.OTP_RESEND_COOLDOWN_SECONDS = '1';
process.env.CLIENT_ORIGIN = 'http://localhost:5173';
process.env.BREVO_API_KEY = '';
process.env.BREVO_SENDER_EMAIL = '';
process.env.CLOUDINARY_CLOUD_NAME = '';
process.env.CLOUDINARY_API_KEY = '';
process.env.CLOUDINARY_API_SECRET = '';
process.env.RAZORPAY_KEY_ID = '';
process.env.RAZORPAY_KEY_SECRET = '';

const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { createApp } = await import('../src/app.js');
const { authService } = await import('../src/core/auth/auth.service.js');
const { plansService } = await import('../src/core/plans/plan.service.js');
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

function makeListingPayload(index, overrides = {}) {
  return {
    title: `Test Residence Unit ${index}`,
    description: `Well-ventilated residential unit number ${index} near city center.`,
    type: 'apartment',
    listingType: 'sale',
    price: 5_000_000 + index * 100_000,
    city: 'Pune',
    locality: 'Baner',
    exactAddress: `Flat ${100 + index}, Sunrise Residency, Baner`,
    area: 1000 + index * 10,
    bedrooms: 2,
    consentAccepted: true,
    ...overrides,
  };
}

describe('Phase 3 — Plans (Quotas, Simultaneous Lock, Admin Assignment, Sponsored Priority & Expiry)', () => {
  let server;
  let baseUrl;
  let adminClient;
  let ownerClient;
  let freeBrokerClient;
  let buyerClient;
  let ownerUser;
  let buyerUser;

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

  before(async () => {
    const host = process.env.TEST_MONGO_HOST || 'mongodb://127.0.0.1:27017';
    const uri = process.env.TEST_MONGODB_URI_P3 || `${host}/uniihub_test_p3`;
    await connectDB(uri);
    await mongoose.connection.db.dropDatabase();

    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    await User.create({
      name: 'Plans Admin',
      email: 'admin@p3.test',
      phone: '9000000033',
      mobileVerified: true,
      passwordHash: await authService.hashPassword('adminpass123'),
      roles: [ROLES.ADMIN],
    });

    adminClient = new TestClient(baseUrl);
    await adminClient.request('POST', '/auth/login', {
      body: { identifier: 'admin@p3.test', password: 'adminpass123' },
    });

    ownerClient = new TestClient(baseUrl);
    ownerUser = await registerViaOtp(ownerClient, {
      name: 'Plan Owner',
      email: 'owner@p3.test',
      phone: '9777711111',
      role: ROLES.OWNER,
    });

    freeBrokerClient = new TestClient(baseUrl);
    await registerViaOtp(freeBrokerClient, {
      name: 'Free Broker',
      email: 'broker@p3.test',
      phone: '9777722222',
      role: ROLES.BROKER,
    });

    buyerClient = new TestClient(baseUrl);
    buyerUser = await registerViaOtp(buyerClient, {
      name: 'Plan Buyer',
      email: 'buyer@p3.test',
      phone: '9777733333',
      role: ROLES.USER,
    });
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.db.dropDatabase();
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
  });

  let draftId;
  const ownerActiveIds = [];

  it('exposes shared plan config and restricts plans to owners and brokers only', async () => {
    const cfg = await buyerClient.request('GET', '/plans/config');
    assert.equal(cfg.status, 200);
    assert.equal(cfg.json.data.plans.free.maxActiveListings, 5);
    assert.equal(cfg.json.data.plans.premium.maxActiveListings, 25);
    assert.equal(cfg.json.data.plans.premium.priceInr, 999);
    assert.equal(cfg.json.data.plans.premium.durationDays, 30);
    assert.equal(cfg.json.data.plans.premium.maxPlotsPerLayout, 100);

    // Buyer (user role) cannot access seller plan usage or have Premium assigned
    const buyerUsage = await buyerClient.request('GET', '/properties/seller/plan-usage');
    assert.equal(buyerUsage.status, 403);

    const futureIso = new Date(Date.now() + 30 * 86400_000).toISOString();
    const assignBuyer = await adminClient.request('PATCH', `/plans/admin/users/${buyerUser.id}`, {
      body: { tier: PLAN_TIERS.PREMIUM, expiresAt: futureIso },
    });
    assert.equal(assignBuyer.status, 400);

    // Past expiry date must be rejected
    const pastIso = new Date(Date.now() - 86400_000).toISOString();
    const assignPast = await adminClient.request('PATCH', `/plans/admin/users/${ownerUser.id}`, {
      body: { tier: PLAN_TIERS.PREMIUM, expiresAt: pastIso },
    });
    assert.equal(assignPast.status, 400);
  });

  it('counts pending/live/on_hold as active (excluding draft/sold) and blocks simultaneous overflow past 5 on Free', async () => {
    // 1. Create a draft (must NOT count toward active)
    const draftRes = await ownerClient.request('POST', '/properties', {
      body: { title: 'Unfinished Draft Flat', asDraft: true },
    });
    assert.equal(draftRes.status, 201);
    draftId = draftRes.json.data.id;

    // 2. Create 1 listing -> approve -> mark SOLD (must NOT count toward active)
    const soldCreate = await ownerClient.request('POST', '/properties', {
      body: makeListingPayload(99),
    });
    assert.equal(soldCreate.status, 201);
    await adminClient.request('PATCH', `/properties/${soldCreate.json.data.id}/status`, {
      body: { status: PROPERTY_STATUS.LIVE },
    });
    const markSold = await ownerClient.request(
      'PATCH',
      `/properties/${soldCreate.json.data.id}/seller-status`,
      { body: { status: PROPERTY_STATUS.SOLD } },
    );
    assert.equal(markSold.status, 200);

    // 3. Create 3 active listings: one stays PENDING, one LIVE, one ON_HOLD
    const p1 = await ownerClient.request('POST', '/properties', { body: makeListingPayload(1) });
    const p2 = await ownerClient.request('POST', '/properties', { body: makeListingPayload(2) });
    const p3 = await ownerClient.request('POST', '/properties', { body: makeListingPayload(3) });
    ownerActiveIds.push(p1.json.data.id, p2.json.data.id, p3.json.data.id);

    await adminClient.request('PATCH', `/properties/${p2.json.data.id}/status`, {
      body: { status: PROPERTY_STATUS.LIVE },
    });
    await adminClient.request('PATCH', `/properties/${p3.json.data.id}/status`, {
      body: { status: PROPERTY_STATUS.LIVE },
    });
    await ownerClient.request('PATCH', `/properties/${p3.json.data.id}/seller-status`, {
      body: { status: PROPERTY_STATUS.ON_HOLD },
    });

    const usageBefore = await ownerClient.request('GET', '/properties/seller/plan-usage');
    assert.equal(usageBefore.status, 200);
    assert.equal(usageBefore.json.data.usage.activeListingsCount, 3);
    assert.equal(usageBefore.json.data.usage.remainingSlots, 2);

    // Ensure CSRF cookie is primed before firing 6 simultaneous POST requests
    await ownerClient.ensureCsrf();

    // 4. Fire 6 simultaneous POST /properties requests when only 2 Free slots remain!
    const concurrentResults = await Promise.all(
      [10, 11, 12, 13, 14, 15].map((n) =>
        ownerClient.request('POST', '/properties', { body: makeListingPayload(n) }),
      ),
    );

    const created = concurrentResults.filter((r) => r.status === 201);
    const blocked = concurrentResults.filter((r) => r.status === 403);
    assert.equal(created.length, 2, 'Exactly 2 simultaneous requests must succeed');
    assert.equal(blocked.length, 4, 'Remaining 4 simultaneous requests must be blocked at 5/5');
    for (const c of created) ownerActiveIds.push(c.json.data.id);

    const usageAtCap = await ownerClient.request('GET', '/properties/seller/plan-usage');
    assert.equal(usageAtCap.json.data.usage.activeListingsCount, 5);
    assert.equal(usageAtCap.json.data.usage.remainingSlots, 0);

    // Submitting draft into pending is also blocked at 5/5
    const submitDraftBlocked = await ownerClient.request('PATCH', `/properties/${draftId}`, {
      body: { ...makeListingPayload(50), submit: true },
    });
    assert.equal(submitDraftBlocked.status, 403);

    // Analytics & CRM are blocked on Free plan
    const freeAnalytics = await ownerClient.request('GET', '/properties/seller/analytics');
    assert.equal(freeAnalytics.status, 403);
    const freeCrm = await ownerClient.request('GET', '/plans/crm-access');
    assert.equal(freeCrm.status, 403);
  });

  it('unlocks 25 slots, Sponsored priority, Analytics, CRM & once-per-account layout after Admin assigns Premium', async () => {
    const expiresAt = new Date(Date.now() + 30 * 86400_000).toISOString();
    const assign = await adminClient.request('PATCH', `/plans/admin/users/${ownerUser.id}`, {
      body: {
        tier: PLAN_TIERS.PREMIUM,
        expiresAt,
        note: 'Manual promotional upgrade',
      },
    });
    assert.equal(assign.status, 200);

    const usagePrem = await ownerClient.request('GET', '/properties/seller/plan-usage');
    assert.equal(usagePrem.json.data.effectiveTier, PLAN_TIERS.PREMIUM);
    assert.equal(usagePrem.json.data.usage.maxActiveListings, 25);

    // Now owner can submit the draft (6th) and create a 7th active listing
    const submitDraftOk = await ownerClient.request('PATCH', `/properties/${draftId}`, {
      body: { ...makeListingPayload(50), submit: true },
    });
    assert.equal(submitDraftOk.status, 200);
    ownerActiveIds.push(draftId);

    const seventh = await ownerClient.request('POST', '/properties', {
      body: makeListingPayload(51),
    });
    assert.equal(seventh.status, 201);
    ownerActiveIds.push(seventh.json.data.id);

    await adminClient.request('PATCH', `/properties/${seventh.json.data.id}/status`, {
      body: { status: PROPERTY_STATUS.LIVE },
    });

    // Free broker creates a NEWER live listing
    const freeBrokerProp = await freeBrokerClient.request('POST', '/properties', {
      body: makeListingPayload(200, { title: 'Newer Free Broker Apartment' }),
    });
    assert.equal(freeBrokerProp.status, 201);
    await adminClient.request('PATCH', `/properties/${freeBrokerProp.json.data.id}/status`, {
      body: { status: PROPERTY_STATUS.LIVE },
    });

    // Public search must rank Premium Sponsored listings FIRST ahead of newer Free Broker listing
    const publicList = await buyerClient.request('GET', '/properties?city=Pune');
    assert.equal(publicList.status, 200);
    const items = publicList.json.data.items;
    assert.equal(items[0].isSponsored, true, 'First listing must be Sponsored');
    const lastItem = items[items.length - 1];
    assert.equal(lastItem.id, freeBrokerProp.json.data.id);
    assert.equal(lastItem.isSponsored, false);

    // Generate view + shortlist + enquiry on seventh listing, then check Premium Analytics & CRM access
    const targetId = seventh.json.data.id;
    await buyerClient.request('GET', `/properties/${targetId}`);
    await buyerClient.request('POST', `/properties/${targetId}/shortlist`, { body: {} });
    await buyerClient.request('POST', `/properties/${targetId}/enquiries`, {
      body: { kind: 'enquiry', message: 'Interested in visiting this weekend.' },
    });

    const analyticsRes = await ownerClient.request('GET', '/properties/seller/analytics');
    assert.equal(analyticsRes.status, 200);
    assert.ok(analyticsRes.json.data.totals.totalViews >= 1);
    assert.equal(analyticsRes.json.data.totals.totalShortlists, 1);
    assert.equal(analyticsRes.json.data.totals.totalEnquiries, 1);

    const crmRes = await ownerClient.request('GET', '/plans/crm-access');
    assert.equal(crmRes.status, 200);

    // Once-per-account layout rule (max 100 plots)
    await assert.rejects(
      () => plansService.reserveOncePerAccountLayout(ownerUser.id, 101),
      /at most 100 plots/,
    );
    await plansService.reserveOncePerAccountLayout(ownerUser.id, 80);
    await assert.rejects(
      () => plansService.reserveOncePerAccountLayout(ownerUser.id, 40),
      /already been used/,
    );
  });

  it('on Premium expiry keeps existing listings, removes Sponsored priority, and blocks new ones while over Free limit', async () => {
    // Expire owner's Premium plan in DB
    await User.updateOne(
      { _id: ownerUser.id },
      { $set: { 'plan.expiresAt': new Date(Date.now() - 60_000) } },
    );

    const usageExpired = await ownerClient.request('GET', '/properties/seller/plan-usage');
    assert.equal(usageExpired.status, 200);
    assert.equal(usageExpired.json.data.effectiveTier, PLAN_TIERS.FREE);
    assert.equal(usageExpired.json.data.subscription.isExpired, true);
    assert.equal(usageExpired.json.data.usage.activeListingsCount, 7, 'All 7 active listings are kept');
    assert.equal(usageExpired.json.data.usage.maxActiveListings, 5);
    assert.equal(usageExpired.json.data.usage.overLimit, true);

    // Sponsored priority is removed immediately: newer Free Broker listing now ranks #1
    const publicAfterExpiry = await buyerClient.request('GET', '/properties?city=Pune');
    assert.equal(publicAfterExpiry.status, 200);
    assert.ok(publicAfterExpiry.json.data.items.every((p) => p.isSponsored === false));
    assert.equal(publicAfterExpiry.json.data.items[0].title, 'Newer Free Broker Apartment');

    // New active listing is blocked while at 7/5
    const blockedWhileOver = await ownerClient.request('POST', '/properties', {
      body: makeListingPayload(77),
    });
    assert.equal(blockedWhileOver.status, 403);

    // Analytics & CRM are gated again after expiry
    const expiredAnalytics = await ownerClient.request('GET', '/properties/seller/analytics');
    assert.equal(expiredAnalytics.status, 403);
  });

  it('reflects only active PromotionCampaign status: expired/paused are ignored, Featured and Sponsored stay independent', async () => {
    const { PromotionCampaign } = await import('../src/core/admin/promotion.model.js');
    const fetchItem = async (id) => {
      const res = await buyerClient.request('GET', '/properties?city=Pune');
      return { items: res.json.data.items, item: res.json.data.items.find((p) => p.id === id) };
    };

    const base = await buyerClient.request('GET', '/properties?city=Pune');
    const target = base.json.data.items[base.json.data.items.length - 1];
    assert.equal(target.isSponsored, false);
    assert.equal(target.isFeatured, false);

    const now = Date.now();
    const DAY = 86_400_000;
    const common = { targetType: 'property', targetId: target.id, priceInr: 499 };

    // Expired and paused sponsored campaigns must NOT show Sponsored
    await PromotionCampaign.create({
      ...common,
      kind: 'sponsored_listing',
      title: 'Expired sponsored',
      startsAt: new Date(now - 5 * DAY),
      endsAt: new Date(now - DAY),
      isActive: true,
    });
    await PromotionCampaign.create({
      ...common,
      kind: 'sponsored_listing',
      title: 'Paused sponsored',
      startsAt: new Date(now - DAY),
      endsAt: new Date(now + 5 * DAY),
      isActive: false,
    });
    let { item } = await fetchItem(target.id);
    assert.equal(item.isSponsored, false);

    // Active Featured campaign: Featured true, Sponsored still false
    await PromotionCampaign.create({
      ...common,
      kind: 'featured_property',
      title: 'Active featured',
      startsAt: new Date(now - DAY),
      endsAt: new Date(now + 5 * DAY),
      isActive: true,
    });
    ({ item } = await fetchItem(target.id));
    assert.equal(item.isFeatured, true);
    assert.equal(item.isSponsored, false);
    assert.equal(item.verificationBadges.identity, false, 'Featured must not imply Verified');

    // Active Sponsored campaign ranks the property first
    await PromotionCampaign.create({
      ...common,
      kind: 'sponsored_listing',
      title: 'Active sponsored',
      startsAt: new Date(now - DAY),
      endsAt: new Date(now + 5 * DAY),
      isActive: true,
    });
    const final = await fetchItem(target.id);
    assert.equal(final.item.isSponsored, true);
    assert.equal(final.items[0].id, target.id);
    assert.equal(final.item.verificationBadges.identity, false, 'Sponsored must not imply Verified');
  });
});
