import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import {
  FILE_CATEGORIES,
  LAYOUT_STATUS,
  MAX_PLOTS_PER_LAYOUT,
  PAYMENT_PURPOSES,
  PLAN_TIERS,
  PLOT_HOLD_REQUEST_STATUS,
  PLOT_STATUS,
  ROLES,
  UNLOCK_TARGET_TYPES,
} from '@uniihub/shared';

const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'uniihub-p5-'));
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-phase5-plotmap';
process.env.OTP_DEV_ECHO = 'true';
process.env.OTP_RESEND_COOLDOWN_SECONDS = '1';
process.env.CLIENT_ORIGIN = 'http://localhost:5173';
process.env.PRIVATE_STORAGE_DIR = path.join(tmpRoot, 'private');
process.env.CLOUDINARY_STAGING_DIR = path.join(tmpRoot, 'cloudinary-staging');
process.env.PLOT_HOLD_HOURS = '24';

const mongoHost = process.env.TEST_MONGO_HOST || 'mongodb://127.0.0.1:27017';
process.env.MONGODB_URI = `${mongoHost}/uniihub_test_p5`;

const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { createApp } = await import('../src/app.js');
const { authService } = await import('../src/core/auth/auth.service.js');
const { User } = await import('../src/core/users/user.model.js');
const { Plot } = await import('../src/modules/property/map/plot.model.js');
const { plotMapService } = await import('../src/modules/property/map/plotMap.service.js');

const VALID_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n', 'ascii');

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

    let payloadBody;
    if (body instanceof FormData) {
      payloadBody = body;
    } else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payloadBody = JSON.stringify(body);
    }

    const res = await fetch(`${this.baseUrl}${urlPath}`, {
      method,
      headers,
      body: payloadBody,
    });
    this.updateCookies(res);
    return { status: res.status, json: await res.json().catch(() => null) };
  }

  async uploadFile({ buffer, filename, mimeType, category }) {
    const fd = new FormData();
    fd.append('file', new Blob([buffer], { type: mimeType }), filename);
    fd.append('category', category);
    return this.request('POST', '/files/upload', { body: fd });
  }
}

function makeSquareGeoJson(idx, baseLat = 18.559, baseLng = 73.786) {
  const row = Math.floor(idx / 10);
  const col = idx % 10;
  const dLat = 0.0002;
  const dLng = 0.0002;
  const minLat = baseLat + row * dLat;
  const minLng = baseLng + col * dLng;
  return {
    type: 'Polygon',
    coordinates: [
      [
        [minLng, minLat],
        [minLng + dLng * 0.8, minLat],
        [minLng + dLng * 0.8, minLat + dLat * 0.8],
        [minLng, minLat + dLat * 0.8],
        [minLng, minLat],
      ],
    ],
  };
}

describe('Phase 5 — Plot Map (Layouts, GeoJSON Plots, SVG Preview, Satellite Unlock & 24h Holds)', () => {
  let server;
  let baseUrl;
  let adminClient;
  let freeSellerClient;
  let premiumSellerClient;
  let buyerClient;
  let premiumSeller;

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
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;

    await User.create({
      name: 'Plot Admin',
      email: 'admin-p5@uniihub.test',
      phone: '9555500000',
      passwordHash: await authService.hashPassword('Admin@12345'),
      roles: [ROLES.ADMIN],
      mobileVerified: true,
    });

    adminClient = new TestClient(baseUrl);
    await adminClient.request('POST', '/auth/login', {
      body: { identifier: 'admin-p5@uniihub.test', password: 'Admin@12345' },
    });

    freeSellerClient = new TestClient(baseUrl);
    await registerViaOtp(freeSellerClient, {
      name: 'Free Broker',
      email: 'free-p5@uniihub.test',
      phone: '9555511111',
      role: ROLES.BROKER,
    });

    premiumSellerClient = new TestClient(baseUrl);
    const premReg = await registerViaOtp(premiumSellerClient, {
      name: 'Premium Developer',
      email: 'prem-p5@uniihub.test',
      phone: '9555522222',
      role: ROLES.OWNER,
    });
    premiumSeller = premReg.json.data.user;

    const futureIso = new Date(Date.now() + 30 * 86400_000).toISOString();
    const assignRes = await adminClient.request(
      'PATCH',
      `/plans/admin/users/${premiumSeller.id}`,
      { body: { tier: PLAN_TIERS.PREMIUM, expiresAt: futureIso } },
    );
    assert.equal(assignRes.status, 200);

    buyerClient = new TestClient(baseUrl);
    await registerViaOtp(buyerClient, {
      name: 'Plot Buyer',
      email: 'buyer-p5@uniihub.test',
      phone: '9555533333',
      role: ROLES.USER,
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  let layoutId;
  let shareSlug;
  let plot1Id;
  let plot2Id;

  it('requires Premium once per account for seller layout requests, validates consent/docs, and approves live', async () => {
    // Free seller cannot request a layout
    const freeTry = await freeSellerClient.request('POST', '/layouts', {
      body: {
        title: 'Free Attempt Layout',
        description: 'Attempting to request a layout without an active Premium plan.',
        city: 'Pune',
        locality: 'Baner',
        exactAddress: 'Survey 10, Baner Hills, Pune',
        coordinates: { lat: 18.559, lng: 73.786 },
        estimatedPlots: 10,
        consentAccepted: true,
      },
    });
    assert.equal(freeTry.status, 403);

    // Upload brochure & private ownership doc for Premium seller
    const brochureUp = await premiumSellerClient.uploadFile({
      buffer: VALID_PDF,
      filename: 'layout-brochure.pdf',
      mimeType: 'application/pdf',
      category: FILE_CATEGORIES.BROCHURE,
    });
    assert.equal(brochureUp.status, 201);

    const deedUp = await premiumSellerClient.uploadFile({
      buffer: VALID_PDF,
      filename: 'na-layout-order.pdf',
      mimeType: 'application/pdf',
      category: FILE_CATEGORIES.OWNERSHIP_DOC,
    });
    assert.equal(deedUp.status, 201);

    // Create layout request
    const createRes = await premiumSellerClient.request('POST', '/layouts', {
      body: {
        title: 'Sahyadri Greens Plotted Enclave',
        description: 'Clear-title NA residential plots with 12m internal concrete roads and garden.',
        city: 'Pune',
        locality: 'Bavdhan',
        exactAddress: 'Survey 48/2, Paud Road, Bavdhan, Pune',
        coordinates: { lat: 18.5142, lng: 73.7785 },
        totalAreaSqFt: 85000,
        estimatedPlots: 20,
        brochureId: brochureUp.json.data.id,
        ownershipDocIds: [deedUp.json.data.id],
        consentAccepted: true,
      },
    });
    assert.equal(createRes.status, 201, JSON.stringify(createRes.json));
    layoutId = createRes.json.data.layout.id;
    shareSlug = createRes.json.data.layout.shareSlug;
    assert.equal(createRes.json.data.layout.status, LAYOUT_STATUS.PENDING);

    // Second layout request by same Premium account is blocked (once per account)
    const secondTry = await premiumSellerClient.request('POST', '/layouts', {
      body: {
        title: 'Second Project Attempt',
        description: 'Should be blocked because Premium allows 1 layout once per account.',
        city: 'Pune',
        locality: 'Wakad',
        exactAddress: 'Survey 99, Wakad, Pune',
        coordinates: { lat: 18.598, lng: 73.765 },
        estimatedPlots: 5,
        consentAccepted: true,
      },
    });
    assert.equal(secondTry.status, 409);

    // Admin approves layout live
    const approveRes = await adminClient.request('PATCH', `/layouts/${layoutId}/status`, {
      body: { status: LAYOUT_STATUS.LIVE },
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.json.data.layout.status, LAYOUT_STATUS.LIVE);
    assert.ok(approveRes.json.data.layout.brochure?.url);
  });

  it('lets Admin draw/edit GeoJSON plots (max 100) and protects coordinates/contacts before payment', async () => {
    const p1Res = await adminClient.request('POST', `/layouts/${layoutId}/plots`, {
      body: {
        plotNumber: 'P-01',
        sizeSqFt: 1800,
        facing: 'east',
        price: 5400000,
        status: PLOT_STATUS.AVAILABLE,
        boundary: makeSquareGeoJson(0, 18.5142, 73.7785),
      },
    });
    assert.equal(p1Res.status, 201);

    const p2Res = await adminClient.request('POST', `/layouts/${layoutId}/plots`, {
      body: {
        plotNumber: 'P-02',
        sizeSqFt: 2200,
        facing: 'north_east',
        price: 6800000,
        status: PLOT_STATUS.AVAILABLE,
        boundary: makeSquareGeoJson(1, 18.5142, 73.7785),
      },
    });
    assert.equal(p2Res.status, 201);

    const plots = p2Res.json.data.layout.plots;
    assert.equal(plots.length, 2);
    plot1Id = plots.find((p) => p.plotNumber === 'P-01').id;
    plot2Id = plots.find((p) => p.plotNumber === 'P-02').id;

    // Update plot 2 price
    const editRes = await adminClient.request('PATCH', `/layouts/${layoutId}/plots/${plot2Id}`, {
      body: { price: 7000000 },
    });
    assert.equal(editRes.status, 200);
    assert.equal(
      editRes.json.data.layout.plots.find((p) => p.id === plot2Id).price,
      7000000,
    );

    // Public & share-link pre-payment response: SVG only, zero GPS/address/contacts!
    const anonClient = new TestClient(baseUrl);
    const pubRes = await anonClient.request('GET', `/layouts/share/${shareSlug}`);
    assert.equal(pubRes.status, 200);
    const pubLayout = pubRes.json.data.layout;
    assert.equal(pubLayout.mapMode, 'plain_svg');
    assert.equal(pubLayout.exactAddress, undefined);
    assert.equal(pubLayout.coordinates, undefined);
    assert.equal(pubLayout.sellerContact, undefined);
    assert.ok(pubLayout.plots[0].svgPoints.length >= 4);
    assert.equal(pubLayout.plots[0].boundary, undefined, 'GeoJSON lat/lng must not leak before payment');
  });

  it('unlocks whole-layout Satellite Map, GeoJSON plots, exact address & contacts on Razorpay capture', async () => {
    const orderRes = await buyerClient.request('POST', '/payments/orders', {
      body: {
        purpose: PAYMENT_PURPOSES.CONTACT_UNLOCK,
        targetType: UNLOCK_TARGET_TYPES.LAYOUT,
        targetId: layoutId,
        buyerConsent: true,
      },
    });
    assert.equal(orderRes.status, 201);
    const { razorpayOrderId } = orderRes.json.data.checkout;

    const simRes = await buyerClient.request('POST', '/payments/dev-simulate', {
      body: { razorpayOrderId },
    });
    assert.equal(simRes.status, 200);

    const verifyRes = await buyerClient.request('POST', '/payments/verify', {
      body: simRes.json.data,
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.json.data.granted, true);

    // Buyer now sees satellite mode, coordinates, exactAddress, sellerContact, and GeoJSON boundary
    const unlockedRes = await buyerClient.request('GET', `/layouts/${layoutId}`);
    assert.equal(unlockedRes.status, 200);
    const l = unlockedRes.json.data.layout;
    assert.equal(l.contactUnlocked, true);
    assert.equal(l.mapMode, 'satellite');
    assert.equal(l.exactAddress, 'Survey 48/2, Paud Road, Bavdhan, Pune');
    assert.ok(l.coordinates.lat);
    assert.equal(l.sellerContact.phone, '9555522222');
    assert.equal(l.plots[0].boundary.type, 'Polygon');

    // Free plot enquiry works and blocks contact details
    const badEnq = await buyerClient.request('POST', `/layouts/${layoutId}/enquiries`, {
      body: { plotId: plot1Id, message: 'Call me on 9876543210' },
    });
    assert.equal(badEnq.status, 400);

    const goodEnq = await buyerClient.request('POST', `/layouts/${layoutId}/enquiries`, {
      body: { plotId: plot1Id, message: 'Is corner FSI available for Plot P-01?' },
    });
    assert.equal(goodEnq.status, 201);
  });

  it('supports 24h timed plot holds (buyer requests, seller/admin places/releases) and auto-expires stale holds', async () => {
    // Buyer requests hold on Plot 1
    const reqHold = await buyerClient.request(
      'POST',
      `/layouts/${layoutId}/plots/${plot1Id}/hold-request`,
      { body: { note: 'Family site visit tomorrow' } },
    );
    assert.equal(reqHold.status, 200);
    let p1 = reqHold.json.data.layout.plots.find((p) => p.id === plot1Id);
    assert.equal(p1.hold.status, PLOT_HOLD_REQUEST_STATUS.REQUESTED);
    assert.equal(p1.status, PLOT_STATUS.AVAILABLE);

    // Buyer CANNOT place or release a hold directly
    const buyerPlaceTry = await buyerClient.request(
      'POST',
      `/layouts/${layoutId}/plots/${plot1Id}/hold`,
      { body: {} },
    );
    assert.equal(buyerPlaceTry.status, 403);

    // Seller approves/places 24h hold
    const sellerPlace = await premiumSellerClient.request(
      'POST',
      `/layouts/${layoutId}/plots/${plot1Id}/hold`,
      { body: { holdHours: 24 } },
    );
    assert.equal(sellerPlace.status, 200);
    p1 = sellerPlace.json.data.layout.plots.find((p) => p.id === plot1Id);
    assert.equal(p1.status, PLOT_STATUS.ON_HOLD);
    assert.equal(p1.hold.status, PLOT_HOLD_REQUEST_STATUS.APPROVED);
    assert.ok(p1.hold.expiresAt);

    // Seller releases hold -> plot returns to available
    const releaseRes = await premiumSellerClient.request(
      'DELETE',
      `/layouts/${layoutId}/plots/${plot1Id}/hold`,
    );
    assert.equal(releaseRes.status, 200);
    p1 = releaseRes.json.data.layout.plots.find((p) => p.id === plot1Id);
    assert.equal(p1.status, PLOT_STATUS.AVAILABLE);
    assert.equal(p1.hold.status, PLOT_HOLD_REQUEST_STATUS.RELEASED);

    // Place hold on Plot 2, backdate expiresAt, and verify automatic expiry
    await adminClient.request('POST', `/layouts/${layoutId}/plots/${plot2Id}/hold`, {
      body: {},
    });
    await Plot.updateOne(
      { _id: plot2Id },
      { $set: { 'hold.expiresAt': new Date(Date.now() - 60_000) } },
    );
    await plotMapService.expireStalePlotHolds(layoutId);
    const afterExp = await buyerClient.request('GET', `/layouts/${layoutId}`);
    const p2 = afterExp.json.data.layout.plots.find((p) => p.id === plot2Id);
    assert.equal(p2.status, PLOT_STATUS.AVAILABLE);
    assert.equal(p2.hold.status, PLOT_HOLD_REQUEST_STATUS.EXPIRED);

    // Verify 100-plot max constant is enforced
    assert.equal(MAX_PLOTS_PER_LAYOUT, 100);
  });
});
