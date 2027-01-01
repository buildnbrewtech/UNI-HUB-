import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import {
  CRM_REMINDER_STATUSES,
  LEAD_KINDS,
  PAYMENT_PURPOSES,
  PLAN_TIERS,
  PROPERTY_STATUS,
  ROLES,
  UNLOCK_TARGET_TYPES,
} from '@uniihub/shared';

const mongoHost = process.env.TEST_MONGO_HOST || 'mongodb://127.0.0.1:27017';
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = `${mongoHost}/uniihub_test_p6`;
process.env.JWT_SECRET = 'test-secret-phase6-crm';
process.env.OTP_DEV_ECHO = 'true';
process.env.OTP_RESEND_COOLDOWN_SECONDS = '10';
process.env.CLIENT_ORIGIN = 'http://localhost:5173';
process.env.CRM_FREE_MAX_CUSTOMERS = '2';
process.env.CRM_FREE_MAX_REMINDERS = '2';
process.env.RAZORPAY_KEY_ID = '';
process.env.RAZORPAY_KEY_SECRET = '';
process.env.RAZORPAY_WEBHOOK_SECRET = '';

const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { createApp } = await import('../src/app.js');
const { authService } = await import('../src/core/auth/auth.service.js');
const { User } = await import('../src/core/users/user.model.js');
const { CrmReminder } = await import('../src/core/crm/reminder.model.js');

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

describe('Phase 6 — CRM (Leads, Customers, Follow-ups, Visit Calendar, Free vs Premium & Contact Protection)', () => {
  let server;
  let baseUrl;
  let adminClient;
  let sellerClient;
  let teammateClient;
  let buyerClient;
  let sellerUser;
  let teammateUser;
  let propId;

  async function registerViaOtp(client, { name, email, phone, role }) {
    const otpSend = await client.request('POST', '/auth/otp/send', {
      body: { phone, purpose: 'register' },
    });
    const otpVerify = await client.request('POST', '/auth/otp/verify', {
      body: { phone, purpose: 'register', otp: otpSend.json.data.devOtp },
    });
    return client.request('POST', '/auth/register', {
      body: {
        name,
        email,
        phone,
        password: 'Password@123',
        role,
        phoneVerificationToken: otpVerify.json.data.verificationToken,
      },
    });
  }

  before(async () => {
    await connectDB();
    await mongoose.connection.db.dropDatabase();

    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    await User.create({
      name: 'CRM Admin',
      email: 'admin-p6@uniihub.test',
      phone: '9444400000',
      passwordHash: await authService.hashPassword('Admin@12345'),
      roles: [ROLES.ADMIN],
      mobileVerified: true,
    });

    adminClient = new TestClient(baseUrl);
    await adminClient.request('POST', '/auth/login', {
      body: { identifier: 'admin-p6@uniihub.test', password: 'Admin@12345' },
    });

    sellerClient = new TestClient(baseUrl);
    const sReg = await registerViaOtp(sellerClient, {
      name: 'Free Broker CRM',
      email: 'seller-p6@uniihub.test',
      phone: '9444411111',
      role: ROLES.BROKER,
    });
    sellerUser = sReg.json.data.user;

    teammateClient = new TestClient(baseUrl);
    const tReg = await registerViaOtp(teammateClient, {
      name: 'Team Broker',
      email: 'team-p6@uniihub.test',
      phone: '9444422222',
      role: ROLES.BROKER,
    });
    teammateUser = tReg.json.data.user;

    buyerClient = new TestClient(baseUrl);
    await registerViaOtp(buyerClient, {
      name: 'Riya Sharma',
      email: 'buyer-p6@uniihub.test',
      phone: '9444433333',
      role: ROLES.USER,
    });

    const propRes = await sellerClient.request('POST', '/properties', {
      body: {
        title: 'CRM Test 2BHK Apartment in Baner',
        description: 'Bright two-bedroom apartment close to schools and metro corridor.',
        type: 'apartment',
        listingType: 'sale',
        price: 7200000,
        city: 'Pune',
        locality: 'Baner',
        exactAddress: 'Flat 304, Palm Grove, Baner, Pune',
        coordinates: { lat: 18.559, lng: 73.786 },
        area: 1120,
        bedrooms: 2,
        consentAccepted: true,
      },
    });
    assert.equal(propRes.status, 201);
    propId = propRes.json.data.id;

    await adminClient.request('PATCH', `/properties/${propId}/status`, {
      body: { status: PROPERTY_STATUS.LIVE },
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
  });

  let leadId;
  let reminderId;

  it('auto-captures enquiries into CRM leads & deduplicated customers without exposing contacts before payment', async () => {
    const enq1 = await buyerClient.request('POST', `/properties/${propId}/enquiries`, {
      body: {
        kind: LEAD_KINDS.SITE_VISIT,
        preferredVisitDate: '2027-02-10',
        preferredVisitSlot: 'morning',
        message: 'Would like to inspect the balcony and parking space.',
      },
    });
    assert.equal(enq1.status, 201);

    // Second enquiry from same buyer must NOT create a duplicate customer
    const enq2 = await buyerClient.request('POST', `/properties/${propId}/enquiries`, {
      body: {
        kind: LEAD_KINDS.ENQUIRY,
        message: 'Is covered parking included in the quoted price?',
      },
    });
    assert.equal(enq2.status, 201);

    const leadsRes = await sellerClient.request('GET', '/crm/leads?q=balcony');
    assert.equal(leadsRes.status, 200);
    assert.equal(leadsRes.json.data.items.length, 1);
    const lead = leadsRes.json.data.items[0];
    leadId = lead.id;
    assert.equal(lead.contactUnlocked, false);
    assert.equal(lead.buyerContact, undefined, 'Buyer contact must not leak before payment');

    const custRes = await sellerClient.request('GET', '/crm/customers');
    assert.equal(custRes.status, 200);
    assert.equal(custRes.json.data.customers.length, 1, 'Duplicate customer records must be prevented');
    assert.equal(custRes.json.data.customers[0].contactUnlocked, false);
    assert.equal(custRes.json.data.customers[0].phone, undefined);
  });

  it('supports Free CRM stages, notes, reminders (pending/overdue/completed), and visit calendar, while enforcing Free limits', async () => {
    // Stage + note update
    const updLead = await sellerClient.request('PATCH', `/crm/leads/${leadId}`, {
      body: { stage: 'interested', note: 'Buyer prefers east-facing balcony.' },
    });
    assert.equal(updLead.status, 200);
    assert.equal(updLead.json.data.lead.stage, 'interested');
    assert.equal(updLead.json.data.lead.notes.length, 1);
    assert.ok(updLead.json.data.lead.activities.length >= 2);

    // Free plan blocks custom stages, team assignment, and advanced analytics
    const customStageTry = await sellerClient.request('PUT', '/crm/custom-stages', {
      body: { customStages: ['Loan Sanctioned'] },
    });
    assert.equal(customStageTry.status, 403);

    const teamTry = await sellerClient.request('PATCH', `/crm/leads/${leadId}`, {
      body: { assignedTo: teammateUser.id },
    });
    assert.equal(teamTry.status, 403);

    const analyticsTry = await sellerClient.request('GET', '/crm/analytics');
    assert.equal(analyticsTry.status, 403);

    // Manual customer creation respects Free limit (2 total: 1 auto + 1 manual allowed, 2nd manual blocked)
    const manual1 = await sellerClient.request('POST', '/crm/customers', {
      body: { name: 'Walk-in Client', phone: '9444499999', preferredCity: 'Pune' },
    });
    assert.equal(manual1.status, 201);

    // Duplicate phone rejected
    const dupPhone = await sellerClient.request('POST', '/crm/customers', {
      body: { name: 'Duplicate Walk-in', phone: '9444499999' },
    });
    assert.equal(dupPhone.status, 409);

    // 3rd customer hits Free limit (CRM_FREE_MAX_CUSTOMERS=2)
    const manual2 = await sellerClient.request('POST', '/crm/customers', {
      body: { name: 'Over Limit Client', phone: '9444488888' },
    });
    assert.equal(manual2.status, 403);

    // Follow-up reminders: create 2 (limit=2), 3rd blocked, past dueAt shows overdue, mark completed
    const rem1 = await sellerClient.request('POST', '/crm/reminders', {
      body: {
        leadId,
        title: 'Follow up on site visit',
        dueAt: new Date(Date.now() - 3600_000).toISOString(),
      },
    });
    assert.equal(rem1.status, 201);
    reminderId = rem1.json.data.reminder.id;
    assert.equal(rem1.json.data.reminder.effectiveStatus, CRM_REMINDER_STATUSES.OVERDUE);

    const rem2 = await sellerClient.request('POST', '/crm/reminders', {
      body: {
        title: 'Send society rules PDF',
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
      },
    });
    assert.equal(rem2.status, 201);

    const rem3 = await sellerClient.request('POST', '/crm/reminders', {
      body: {
        title: 'Over Free limit reminder',
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
      },
    });
    assert.equal(rem3.status, 403);

    const markDone = await sellerClient.request('PATCH', `/crm/reminders/${reminderId}`, {
      body: { status: CRM_REMINDER_STATUSES.COMPLETED },
    });
    assert.equal(markDone.status, 200);
    assert.equal(markDone.json.data.reminder.effectiveStatus, CRM_REMINDER_STATUSES.COMPLETED);

    // Site Visit Calendar: reschedule & cancel
    const resched = await sellerClient.request('PATCH', `/crm/visits/${leadId}`, {
      body: {
        visitStatus: 'rescheduled',
        preferredVisitDate: '2027-02-15',
        preferredVisitSlot: 'afternoon',
      },
    });
    assert.equal(resched.status, 200);
    assert.equal(resched.json.data.visit.visitStatus, 'rescheduled');

    const cancelVisit = await sellerClient.request('PATCH', `/crm/visits/${leadId}`, {
      body: { visitStatus: 'cancelled' },
    });
    assert.equal(cancelVisit.status, 200);
    assert.equal(cancelVisit.json.data.visit.visitStatus, 'cancelled');

    await CrmReminder.deleteMany({ seller: sellerUser.id, status: CRM_REMINDER_STATUSES.PENDING });
  });

  it('unlocks Premium CRM features (custom stages, team assignment, unlimited records, analytics) and reveals Call/WhatsApp only after paid unlock', async () => {
    const futureIso = new Date(Date.now() + 30 * 86400_000).toISOString();
    await adminClient.request('PATCH', `/plans/admin/users/${sellerUser.id}`, {
      body: { tier: PLAN_TIERS.PREMIUM, expiresAt: futureIso },
    });

    const stagesRes = await sellerClient.request('PUT', '/crm/custom-stages', {
      body: { customStages: ['Token Paid', 'Bank Loan'] },
    });
    assert.equal(stagesRes.status, 200);
    assert.deepEqual(stagesRes.json.data.customStages, ['Token Paid', 'Bank Loan']);

    const assignRes = await sellerClient.request('PATCH', `/crm/leads/${leadId}`, {
      body: {
        stage: 'converted',
        customStage: 'Token Paid',
        assignedTo: teammateUser.id,
      },
    });
    assert.equal(assignRes.status, 200);
    assert.equal(assignRes.json.data.lead.assignedTo.id, teammateUser.id);
    assert.equal(assignRes.json.data.lead.customStage, 'Token Paid');

    // Premium analytics succeeds
    const analyticsRes = await sellerClient.request('GET', '/crm/analytics');
    assert.equal(analyticsRes.status, 200);
    assert.equal(analyticsRes.json.data.convertedLeads, 1);

    // Unlimited customers on Premium
    const extraCust = await sellerClient.request('POST', '/crm/customers', {
      body: { name: 'Premium Unlimited Client', phone: '9444477777' },
    });
    assert.equal(extraCust.status, 201);

    // Complete buyer paid unlock -> Call & WhatsApp links now appear in CRM
    const orderRes = await buyerClient.request('POST', '/payments/orders', {
      body: {
        purpose: PAYMENT_PURPOSES.CONTACT_UNLOCK,
        targetType: UNLOCK_TARGET_TYPES.PROPERTY,
        targetId: propId,
        buyerConsent: true,
      },
    });
    assert.equal(orderRes.status, 201);
    const simRes = await buyerClient.request('POST', '/payments/dev-simulate', {
      body: { razorpayOrderId: orderRes.json.data.checkout.razorpayOrderId },
    });
    const verRes = await buyerClient.request('POST', '/payments/verify', {
      body: simRes.json.data,
    });
    assert.equal(verRes.status, 200);

    const unlockedLeads = await sellerClient.request('GET', '/crm/leads?unlockedOnly=true');
    assert.equal(unlockedLeads.status, 200);
    assert.ok(unlockedLeads.json.data.items.length >= 1);
    const unlocked = unlockedLeads.json.data.items[0];
    assert.equal(unlocked.contactUnlocked, true);
    assert.equal(unlocked.buyerContact.callUrl, 'tel:+919444433333');
    assert.equal(unlocked.buyerContact.whatsappUrl, 'https://wa.me/919444433333');
  });

  it('enforces cross-seller ownership, simultaneous enquiry deduplication, concurrent Free reminder limits, layout/plot capture, and consent-withdrawal contact hiding', async () => {
    // 1. An unrelated broker cannot modify seller's lead, reminder, or visit
    const unrelatedBroker = new TestClient(baseUrl);
    await registerViaOtp(unrelatedBroker, {
      name: 'Unrelated Broker',
      email: 'other-p6@uniihub.test',
      phone: '9444466666',
      role: ROLES.BROKER,
    });
    const otherLeadEdit = await unrelatedBroker.request('PATCH', `/crm/leads/${leadId}`, {
      body: { stage: 'lost' },
    });
    assert.equal(otherLeadEdit.status, 403);

    const otherVisitEdit = await teammateClient.request('PATCH', `/crm/visits/${leadId}`, {
      body: { visitStatus: 'confirmed' },
    });
    assert.equal(otherVisitEdit.status, 403);

    // Teammate cannot attach seller's leadId to teammate's reminder
    const foreignReminder = await teammateClient.request('POST', '/crm/reminders', {
      body: {
        leadId,
        title: 'Cross-tenant hijack attempt',
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
      },
    });
    assert.equal(foreignReminder.status, 404);

    // 2. Concurrent Free reminder limit enforcement on teammateClient (limit = 2)
    const remBurst = await Promise.all(
      [1, 2, 3].map((n) =>
        teammateClient.request('POST', '/crm/reminders', {
          body: {
            title: `Concurrent Reminder ${n}`,
            dueAt: new Date(Date.now() + 86400_000).toISOString(),
          },
        }),
      ),
    );
    const createdRems = remBurst.filter((r) => r.status === 201);
    const blockedRems = remBurst.filter((r) => r.status === 403);
    assert.equal(createdRems.length, 2, 'At most 2 concurrent reminders allowed on Free');
    assert.equal(blockedRems.length, 1, '3rd concurrent reminder must be rejected with 403');

    // 3. Simultaneous enquiries from a brand-new buyer deduplicate into 1 CrmCustomer
    const buyer2Client = new TestClient(baseUrl);
    await registerViaOtp(buyer2Client, {
      name: 'Concurrent Buyer',
      email: 'buyer2-p6@uniihub.test',
      phone: '9444455555',
      role: ROLES.USER,
    });
    const [e1, e2] = await Promise.all([
      buyer2Client.request('POST', `/properties/${propId}/enquiries`, {
        body: { kind: LEAD_KINDS.ENQUIRY, message: 'Simultaneous enquiry 1' },
      }),
      buyer2Client.request('POST', `/properties/${propId}/enquiries`, {
        body: { kind: LEAD_KINDS.ENQUIRY, message: 'Simultaneous enquiry 2' },
      }),
    ]);
    assert.equal(e1.status, 201);
    assert.equal(e2.status, 201);

    const custList = await sellerClient.request('GET', '/crm/customers');
    const matchingBuyer2 = custList.json.data.customers.filter(
      (c) => c.source === 'platform_enquiry',
    );
    assert.equal(
      matchingBuyer2.length,
      2,
      'Must have exactly 2 deduplicated platform customers (buyer1 + buyer2)',
    );

    // 4. Layout + plot enquiry captures CRM lead & customer without leaking contacts
    const layoutRes = await sellerClient.request('POST', '/layouts', {
      body: {
        title: 'CRM Audit Plot Project',
        description: 'Residential plotted layout with wide roads and clear title.',
        city: 'Pune',
        locality: 'Hinjewadi',
        exactAddress: 'Survey 21, Phase 2, Hinjewadi, Pune',
        coordinates: { lat: 18.591, lng: 73.738 },
        estimatedPlots: 5,
        consentAccepted: true,
      },
    });
    assert.equal(layoutRes.status, 201);
    const lid = layoutRes.json.data.layout.id;
    await adminClient.request('PATCH', `/layouts/${lid}/status`, {
      body: { status: 'live' },
    });
    const plotAdd = await adminClient.request('POST', `/layouts/${lid}/plots`, {
      body: {
        plotNumber: 'C-01',
        sizeSqFt: 1500,
        facing: 'east',
        price: 4500000,
        boundary: {
          type: 'Polygon',
          coordinates: [
            [
              [73.738, 18.591],
              [73.7382, 18.591],
              [73.7382, 18.5912],
              [73.738, 18.5912],
              [73.738, 18.591],
            ],
          ],
        },
      },
    });
    const pid = plotAdd.json.data.layout.plots[0].id;
    const plotEnq = await buyer2Client.request('POST', `/layouts/${lid}/enquiries`, {
      body: { plotId: pid, message: 'Interested in Plot C-01 corner dimensions' },
    });
    assert.equal(plotEnq.status, 201);

    const crmAfterPlot = await sellerClient.request('GET', '/crm/leads?q=C-01');
    assert.equal(crmAfterPlot.status, 200);
    assert.equal(crmAfterPlot.json.data.items.length, 1);
    assert.equal(crmAfterPlot.json.data.items[0].plotNumber, 'C-01');
    assert.equal(crmAfterPlot.json.data.items[0].contactUnlocked, false);
    assert.equal(crmAfterPlot.json.data.items[0].buyerContact, undefined);

    // 5. Consent withdrawal on propId immediately hides buyer1 contacts in CRM
    const withdrawRes = await sellerClient.request('POST', `/properties/${propId}/withdraw-consent`, {
      body: {},
    });
    assert.equal(withdrawRes.status, 200);

    const afterWithdraw = await sellerClient.request('GET', '/crm/leads?unlockedOnly=true');
    assert.equal(afterWithdraw.status, 200);
    assert.equal(
      afterWithdraw.json.data.items.length,
      0,
      'Withdrawn consent must hide unlocked contacts in CRM',
    );
  });

  it('supports manual CRM lead creation, reminder rescheduling, and isolated manual payment reminders', async () => {
    const manualLeadRes = await sellerClient.request('POST', '/crm/leads', {
      body: {
        name: 'Walk-in Prospect',
        phone: '9822211100',
        email: 'walkin@p6.test',
        propertyId: propId,
        requirement: 'Looking for 2 BHK ready possession in Baner',
        budget: 7200000,
        leadSource: 'walk_in',
        stage: 'interested',
        note: 'Visited office on Saturday',
      },
    });
    assert.equal(manualLeadRes.status, 201);
    assert.equal(manualLeadRes.json.data.lead.leadSource, 'walk_in');
    assert.equal(manualLeadRes.json.data.lead.budget, 7200000);
    assert.equal(manualLeadRes.json.data.lead.buyerContact.phone, '9822211100');

    const ov = await sellerClient.request('GET', '/crm/overview');
    assert.equal(ov.status, 200);
    assert.ok(ov.json.data.stageCounts.interested >= 1);

    // Reschedule a follow-up reminder
    const newRem = await sellerClient.request('POST', '/crm/reminders', {
      body: {
        title: 'Callback Walk-in Prospect',
        dueAt: new Date(Date.now() + 3600_000).toISOString(),
      },
    });
    assert.equal(newRem.status, 201);
    const nextDue = new Date(Date.now() + 172800_000).toISOString();
    const resched = await sellerClient.request('PATCH', `/crm/reminders/${newRem.json.data.reminder.id}`, {
      body: { dueAt: nextDue },
    });
    assert.equal(resched.status, 200);
    assert.equal(new Date(resched.json.data.reminder.dueAt).toISOString(), nextDue);

    // Manual payment reminder CRUD + isolation
    const prCreate = await sellerClient.request('POST', '/crm/payment-reminders', {
      body: {
        customerName: 'Walk-in Prospect',
        purpose: 'Booking Token Follow-up',
        expectedAmount: 50000,
        dueDate: new Date(Date.now() + 86400_000).toISOString(),
        status: 'pending',
        note: 'Cheque promised Monday',
      },
    });
    assert.equal(prCreate.status, 201);
    const prId = prCreate.json.data.paymentReminder.id;

    // Teammate / other seller cannot modify sellerClient's payment reminder
    const crossUpdate = await teammateClient.request('PATCH', `/crm/payment-reminders/${prId}`, {
      body: { status: 'paid' },
    });
    assert.equal(crossUpdate.status, 404);

    const prUpdate = await sellerClient.request('PATCH', `/crm/payment-reminders/${prId}`, {
      body: { status: 'reminder_sent' },
    });
    assert.equal(prUpdate.status, 200);
    assert.equal(prUpdate.json.data.paymentReminder.status, 'reminder_sent');

    const prList = await sellerClient.request('GET', '/crm/payment-reminders');
    assert.equal(prList.status, 200);
    assert.equal(prList.json.data.paymentReminders.length, 1);

    const prDel = await sellerClient.request('DELETE', `/crm/payment-reminders/${prId}`);
    assert.equal(prDel.status, 200);
  });
});
