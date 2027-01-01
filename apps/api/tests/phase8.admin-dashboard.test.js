import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { ADMIN_ROLES, PROPERTY_STATUS, ROLES } from '@uniihub/shared';

const mongoHost = process.env.TEST_MONGO_HOST || 'mongodb://127.0.0.1:27017';
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = `${mongoHost}/uniihub_test_p8_admin`;
process.env.JWT_SECRET = 'test-secret-phase12-admin';
process.env.OTP_DEV_ECHO = 'true';
process.env.OTP_RESEND_COOLDOWN_SECONDS = '1';
process.env.CLIENT_ORIGIN = 'http://localhost:5173';
process.env.RAZORPAY_KEY_ID = '';
process.env.RAZORPAY_KEY_SECRET = '';
process.env.RAZORPAY_WEBHOOK_SECRET = '';
process.env.CLOUDINARY_CLOUD_NAME = '';
process.env.CLOUDINARY_API_KEY = '';
process.env.CLOUDINARY_API_SECRET = '';
process.env.PRIVATE_S3_ENDPOINT = '';
process.env.BREVO_API_KEY = '';
process.env.BREVO_SENDER_EMAIL = '';

const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { createApp } = await import('../src/app.js');
const { authService } = await import('../src/core/auth/auth.service.js');
const { User } = await import('../src/core/users/user.model.js');
const { Property } = await import('../src/modules/property/property.model.js');
const { Lead } = await import('../src/core/leads/lead.model.js');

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
  get(p) {
    return this.req('GET', p);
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

async function loginAs(email, password = 'AdminPass@123') {
  const c = new TestClient(baseUrl);
  await c.initCsrf();
  const res = await c.post('/auth/login', { identifier: email, password });
  assert.equal(res.status, 200);
  return c;
}

describe('Phase 12 — Central UniiHub Admin Dashboard & Scoped RBAC', () => {
  let superAdmin;
  let opsAdmin;
  let finAdmin;
  let supAdmin;
  let buyerUser;
  let brokerUser;
  let testProp;

  before(async () => {
    await connectDB();
    await mongoose.connection.dropDatabase();
    const app = createApp();
    server = app.listen(0);
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;

    const passHash = await authService.hashPassword('AdminPass@123');
    superAdmin = await User.create({
      name: 'Super Admin',
      email: 'super@p12.test',
      phone: '9222200001',
      mobileVerified: true,
      passwordHash: passHash,
      roles: [ROLES.SUPER_ADMIN],
    });
    opsAdmin = await User.create({
      name: 'Ops Admin',
      email: 'ops@p12.test',
      phone: '9222200002',
      mobileVerified: true,
      passwordHash: passHash,
      roles: [ADMIN_ROLES.OPERATIONS_ADMIN],
    });
    finAdmin = await User.create({
      name: 'Finance Admin',
      email: 'fin@p12.test',
      phone: '9222200003',
      mobileVerified: true,
      passwordHash: passHash,
      roles: [ADMIN_ROLES.FINANCE_ADMIN],
    });
    supAdmin = await User.create({
      name: 'Support Admin',
      email: 'support@p12.test',
      phone: '9222200004',
      mobileVerified: true,
      passwordHash: passHash,
      roles: [ADMIN_ROLES.SUPPORT_ADMIN],
    });
    buyerUser = await User.create({
      name: 'Regular Buyer',
      email: 'buyer@p12.test',
      phone: '9222200005',
      mobileVerified: true,
      passwordHash: passHash,
      roles: [ROLES.USER],
    });
    brokerUser = await User.create({
      name: 'Sample Broker',
      email: 'broker@p12.test',
      phone: '9222200006',
      mobileVerified: true,
      passwordHash: passHash,
      roles: [ROLES.BROKER],
    });

    testProp = await Property.create({
      title: 'Admin Stats Test Listing',
      description: 'Live listing for Phase 12 overview stats.',
      type: 'apartment',
      listingType: 'sale',
      price: 5000000,
      city: 'Nagpur',
      locality: 'Manish Nagar',
      exactAddress: 'Flat 1, Nagpur',
      area: 1200,
      owner: brokerUser._id,
      listedByRole: ROLES.BROKER,
      status: PROPERTY_STATUS.LIVE,
      sellerConsent: { accepted: true, acceptedAt: new Date(), termsVersion: 'v1' },
    });
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDB();
    server?.close();
  });

  it('rejects unauthenticated and non-admin access to central admin endpoints', async () => {
    const anon = new TestClient(baseUrl);
    const r1 = await anon.get('/admin/overview');
    assert.equal(r1.status, 401);

    const buyer = await loginAs(buyerUser.email);
    const r2 = await buyer.get('/admin/overview');
    assert.equal(r2.status, 403);
    const r3 = await buyer.get('/admin/staff');
    assert.equal(r3.status, 403);
  });

  it('returns real MongoDB statistics, recent activity, and service-ready metadata', async () => {
    const sup = await loginAs(superAdmin.email);
    const ov = await sup.get('/admin/overview');
    assert.equal(ov.status, 200);
    assert.equal(ov.data.userStatistics.totalUsers, 6);
    assert.equal(ov.data.providerStatistics.totalBrokers, 1);
    assert.equal(ov.data.propertyStatistics.totalProperties, 1);
    assert.equal(ov.data.propertyStatistics.activeListings, 1);
    assert.equal(ov.data.propertyStatistics.buyListings, 1);
    assert.ok(Array.isArray(ov.data.recentActivity.recentRegistrations));
    assert.ok(Array.isArray(ov.data.recentActivity.recentPropertySubmissions));
    const propSvc = ov.data.services.find((s) => s.key === 'property');
    assert.equal(propSvc?.status, 'active');
    const eventsSvc = ov.data.services.find((s) => s.key === 'events');
    assert.equal(eventsSvc?.status, 'planned');
  });

  it('enforces scoped admin permissions and prevents privilege escalation', async () => {
    const ops = await loginAs(opsAdmin.email);
    assert.equal((await ops.get('/users')).status, 200);
    assert.equal((await ops.get('/properties/admin/pending')).status, 200);
    assert.equal((await ops.get('/plans/admin/sellers')).status, 403);
    assert.equal((await ops.get('/payments/admin/orders')).status, 403);
    assert.equal((await ops.get('/admin/staff')).status, 403);

    const fin = await loginAs(finAdmin.email);
    assert.equal((await fin.get('/plans/admin/sellers')).status, 200);
    assert.equal((await fin.get('/payments/admin/orders')).status, 200);
    assert.equal((await fin.get('/users')).status, 403);
    assert.equal((await fin.get('/properties/admin/pending')).status, 403);
    assert.equal((await fin.get('/admin/staff')).status, 403);

    const sup = await loginAs(supportAdminEmail());
    assert.equal((await sup.get('/properties/admin/reports')).status, 200);
    assert.equal((await sup.get('/plans/admin/sellers')).status, 403);
    assert.equal((await sup.get('/properties/admin/pending')).status, 403);
    assert.equal((await sup.get('/admin/staff')).status, 403);

    // Super Admin can manage staff & cannot demote self
    const sa = await loginAs(superAdmin.email);
    const staffRes = await sa.get('/admin/staff');
    assert.equal(staffRes.status, 200);
    assert.equal(staffRes.data.length, 4);

    const selfDemote = await sa.patch(`/admin/staff/${superAdmin.id}/role`, {
      adminRole: ADMIN_ROLES.SUPPORT_ADMIN,
    });
    assert.equal(selfDemote.status, 400);

    const updateRole = await sa.patch(`/admin/staff/${supAdmin.id}/role`, {
      adminRole: ADMIN_ROLES.OPERATIONS_ADMIN,
    });
    assert.equal(updateRole.status, 200);
    assert.ok(updateRole.data.roles.includes(ADMIN_ROLES.OPERATIONS_ADMIN));
  });

  it('applies dynamic PlanConfig updates at runtime with cache invalidation and persists tickets & services', async () => {
    const sa = await loginAs(superAdmin.email);

    // 1. List & update Free plan limit dynamically (5 -> 7)
    const plansRes = await sa.get('/admin/plans');
    assert.equal(plansRes.status, 200);
    const freePlan = plansRes.data.find((p) => p.slug === 'free');
    assert.ok(freePlan);

    const patchPlan = await sa.patch(`/admin/plans/${freePlan.id}`, {
      limits: { maxActiveListings: 7 },
    });
    assert.equal(patchPlan.status, 200);

    // Verify /plans/config reflects updated MongoDB PlanConfig immediately
    const publicCfg = await sa.get('/plans/config');
    assert.equal(publicCfg.status, 200);
    assert.equal(publicCfg.data.plans.free.maxActiveListings, 7);

    // 2. Support ticket creation + internal note persistence
    const tktRes = await sa.post('/admin/tickets', {
      category: 'user_complaint',
      subject: 'Test Support Case',
      description: 'Verifying ticket persistence.',
    });
    assert.equal(tktRes.status, 201);
    const noteRes = await sa.post(`/admin/tickets/${tktRes.data.id}/notes`, {
      note: 'Internal QA note',
    });
    assert.equal(noteRes.status, 200);
    assert.equal(noteRes.data.internalNotes.length, 1);

    // 3. Service Registry persistence
    const svcRes = await sa.patch('/admin/services/events', { status: 'inactive', isVisible: false });
    assert.equal(svcRes.status, 200);
    assert.equal(svcRes.data.status, 'inactive');
  });

  it('enforces dynamic Free and Premium CRM limits from PlanConfig and applies admin updates immediately', async () => {
    const sa = await loginAs(superAdmin.email);
    const broker = await loginAs(brokerUser.email);

    const plansRes = await sa.get('/admin/plans');
    assert.equal(plansRes.status, 200);
    const freePlan = plansRes.data.find((p) => p.slug === 'free');
    const premiumPlan = plansRes.data.find((p) => p.slug === 'premium');
    assert.ok(freePlan && premiumPlan);

    // Seed 2 leads for brokerUser to verify dynamic maxMonthlyLeads enforcement
    await Lead.create([
      {
        property: testProp._id,
        buyer: buyerUser._id,
        seller: brokerUser._id,
        message: 'First enquiry for CRM limit check',
      },
      {
        property: testProp._id,
        buyer: buyerUser._id,
        seller: brokerUser._id,
        message: 'Second enquiry for CRM limit check',
      },
    ]);

    // 1. Set tight Free CRM limits via Admin PlanConfig
    const patchFree1 = await sa.patch(`/admin/plans/${freePlan.id}`, {
      limits: { maxMonthlyLeads: 1, maxCustomers: 1, maxActiveReminders: 1 },
    });
    assert.equal(patchFree1.status, 200);

    const freeOv1 = await broker.get('/crm/overview');
    assert.equal(freeOv1.status, 200);
    assert.equal(freeOv1.data.tier, 'free');
    assert.equal(freeOv1.data.limits.maxMonthlyLeads, 1);
    assert.equal(freeOv1.data.limits.maxCustomers, 1);
    assert.equal(freeOv1.data.limits.maxActiveReminders, 1);

    // Monthly lead limit enforced in GET /crm/leads
    const leads1 = await broker.get('/crm/leads');
    assert.equal(leads1.status, 200);
    assert.equal(leads1.data.items.length, 1);
    assert.equal(leads1.data.truncatedByFreeLimit, true);
    assert.equal(leads1.data.maxMonthlyLeads, 1);

    // Concurrent customer creation respects PlanConfig limit=1
    const [c1, c2] = await Promise.all([
      broker.post('/crm/customers', { name: 'Cust One', phone: '9800011101' }),
      broker.post('/crm/customers', { name: 'Cust Two', phone: '9800011102' }),
    ]);
    const custStatuses = [c1.status, c2.status].sort((a, b) => a - b);
    assert.deepEqual(custStatuses, [201, 403]);

    // Active reminder limit=1 enforced
    const dueFuture = new Date(Date.now() + 86_400_000).toISOString();
    const r1 = await broker.post('/crm/reminders', { title: 'Follow up 1', dueAt: dueFuture });
    assert.equal(r1.status, 201);
    const r2 = await broker.post('/crm/reminders', { title: 'Follow up 2', dueAt: dueFuture });
    assert.equal(r2.status, 403);

    // 2. Admin increases Free CRM limits at runtime without restarting API
    const patchFree2 = await sa.patch(`/admin/plans/${freePlan.id}`, {
      limits: { maxMonthlyLeads: 3, maxCustomers: 2, maxActiveReminders: 2 },
    });
    assert.equal(patchFree2.status, 200);

    const freeOv2 = await broker.get('/crm/overview');
    assert.equal(freeOv2.status, 200);
    assert.equal(freeOv2.data.limits.maxMonthlyLeads, 3);
    assert.equal(freeOv2.data.limits.maxCustomers, 2);
    assert.equal(freeOv2.data.limits.maxActiveReminders, 2);

    const leads2 = await broker.get('/crm/leads');
    assert.equal(leads2.status, 200);
    assert.equal(leads2.data.items.length, 2);
    assert.equal(leads2.data.truncatedByFreeLimit, false);

    // 2nd customer & 2nd reminder now succeed; 3rd is blocked
    const c3 = await broker.post('/crm/customers', { name: 'Cust Three', phone: '9800011103' });
    assert.equal(c3.status, 201);
    const c4 = await broker.post('/crm/customers', { name: 'Cust Four', phone: '9800011104' });
    assert.equal(c4.status, 403);

    const r3 = await broker.post('/crm/reminders', { title: 'Follow up 3', dueAt: dueFuture });
    assert.equal(r3.status, 201);
    const r4 = await broker.post('/crm/reminders', { title: 'Follow up 4', dueAt: dueFuture });
    assert.equal(r4.status, 403);

    // 3. Assign Premium to brokerUser & verify dynamic Premium CRM limits from PlanConfig
    const assignPrem = await sa.patch(`/plans/admin/users/${brokerUser.id}`, {
      tier: 'premium',
      expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    });
    assert.equal(assignPrem.status, 200);

    const patchPrem1 = await sa.patch(`/admin/plans/${premiumPlan.id}`, {
      limits: { maxMonthlyLeads: 1, maxCustomers: 3, maxActiveReminders: 2 },
      features: { advancedCrm: true, advancedAnalytics: true },
    });
    assert.equal(patchPrem1.status, 200);

    const premOv1 = await broker.get('/crm/overview');
    assert.equal(premOv1.status, 200);
    assert.equal(premOv1.data.tier, 'premium');
    assert.equal(premOv1.data.limits.maxMonthlyLeads, 1);
    assert.equal(premOv1.data.limits.maxCustomers, 3);
    assert.equal(premOv1.data.limits.maxActiveReminders, 2);
    assert.equal(premOv1.data.limits.customStages, true);
    assert.equal(premOv1.data.limits.advancedAnalytics, true);

    // 3rd customer allowed under Premium cap=3; 4th blocked
    const c5 = await broker.post('/crm/customers', { name: 'Cust Five', phone: '9800011105' });
    assert.equal(c5.status, 201);
    const c6 = await broker.post('/crm/customers', { name: 'Cust Six', phone: '9800011106' });
    assert.equal(c6.status, 403);

    // 3rd reminder blocked under Premium cap=2
    const r5 = await broker.post('/crm/reminders', { title: 'Follow up 5', dueAt: dueFuture });
    assert.equal(r5.status, 403);

    // Admin updates Premium limits at runtime -> immediately unblocked without restart
    const patchPrem2 = await sa.patch(`/admin/plans/${premiumPlan.id}`, {
      limits: { maxMonthlyLeads: 10, maxCustomers: 5, maxActiveReminders: 5 },
    });
    assert.equal(patchPrem2.status, 200);

    const c7 = await broker.post('/crm/customers', { name: 'Cust Seven', phone: '9800011107' });
    assert.equal(c7.status, 201);
    const r6 = await broker.post('/crm/reminders', { title: 'Follow up 6', dueAt: dueFuture });
    assert.equal(r6.status, 201);
    const premLeads = await broker.get('/crm/leads');
    assert.equal(premLeads.status, 200);
    assert.equal(premLeads.data.items.length, 2);
  });

  function supportAdminEmail() {
    return supAdmin.email;
  }
});
