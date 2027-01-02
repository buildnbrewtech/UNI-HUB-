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
process.env.RAZORPAY_KEY_ID = '';
process.env.RAZORPAY_KEY_SECRET = '';
process.env.RAZORPAY_WEBHOOK_SECRET = '';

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

  it('supports Admin-to-Provider mapping workflow, boundary/common-area saving, correction requests, and isolation', async () => {
    // 1. Admin saves project boundary & common areas (road + entrance)
    const geoRes = await adminClient.request('PATCH', `/layouts/${layoutId}/mapping-geometry`, {
      body: {
        projectBoundary: {
          type: 'Polygon',
          coordinates: [
            [
              [73.785, 18.558],
              [73.788, 18.558],
              [73.788, 18.561],
              [73.785, 18.561],
              [73.785, 18.558],
            ],
          ],
        },
        commonAreas: [
          {
            id: 'road-1',
            type: 'road',
            label: '40 ft Main Road',
            geometryType: 'LineString',
            coordinates: [
              [73.7855, 18.559],
              [73.7875, 18.559],
            ],
          },
          {
            id: 'gate-1',
            type: 'entrance',
            label: 'Main Gate',
            geometryType: 'Point',
            coordinates: [73.7855, 18.5585],
          },
        ],
      },
    });
    assert.equal(geoRes.status, 200);
    assert.equal(geoRes.json.data.layout.projectBoundary.type, 'Polygon');
    assert.equal(geoRes.json.data.layout.commonAreas.length, 2);

    // 2. Admin sets workflow to mapping_completed -> notifies provider
    const compRes = await adminClient.request('PATCH', `/layouts/${layoutId}/mapping-workflow`, {
      body: { mappingStatus: 'mapping_completed' },
    });
    assert.equal(compRes.status, 200);
    assert.equal(compRes.json.data.layout.mappingStatus, 'mapping_completed');
    assert.ok(compRes.json.data.layout.mappingCompletedAt);

    // 3. Another provider CANNOT review or edit someone else's layout
    const otherRev = await freeSellerClient.request('POST', `/layouts/${layoutId}/provider-review`, {
      body: { action: 'approve_for_publish' },
    });
    assert.equal(otherRev.status, 403);

    // 4. Owning provider requests a correction -> returns to mapping_in_progress
    const corrRes = await premiumSellerClient.request(
      'POST',
      `/layouts/${layoutId}/provider-review`,
      { body: { action: 'request_correction', note: 'Update Plot P-01 dimensions to 40x50 ft' } },
    );
    assert.equal(corrRes.status, 200);
    assert.equal(corrRes.json.data.layout.mappingStatus, 'mapping_in_progress');

    // 5. Provider CANNOT directly publish or update admin workflow
    const providerPubTry = await premiumSellerClient.request(
      'PATCH',
      `/layouts/${layoutId}/mapping-workflow`,
      { body: { mappingStatus: 'published' } },
    );
    assert.equal(providerPubTry.status, 403);

    // 6. Admin completes again -> provider confirms for publication -> admin publishes
    await adminClient.request('PATCH', `/layouts/${layoutId}/mapping-workflow`, {
      body: { mappingStatus: 'mapping_completed' },
    });
    const confirmRes = await premiumSellerClient.request(
      'POST',
      `/layouts/${layoutId}/provider-review`,
      { body: { action: 'approve_for_publish' } },
    );
    assert.equal(confirmRes.status, 200);
    assert.equal(confirmRes.json.data.layout.mappingStatus, 'approved');

    const pubRes = await adminClient.request('PATCH', `/layouts/${layoutId}/mapping-workflow`, {
      body: { mappingStatus: 'published' },
    });
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.json.data.layout.mappingStatus, 'published');
    assert.equal(pubRes.json.data.layout.status, 'live');
  });

  it('supports Broker private plot drafts, self-drawing, cross-broker isolation, restricted client preview, admin verification, and approved-layout revision locks', async () => {
    // Register a second broker to test cross-broker isolation and verification submission
    const broker2Client = new TestClient(baseUrl);
    const b2Reg = await registerViaOtp(broker2Client, {
      name: 'Broker Two',
      email: 'broker2-p5@uniihub.test',
      phone: '9555544444',
      role: ROLES.BROKER,
    });
    assert.equal(b2Reg.status, 201);
    const broker2User = b2Reg.json.data.user;

    // 1. Free broker can create, reopen, edit, and delete a PRIVATE DRAFT without Admin approval
    const tempDraftRes = await freeSellerClient.request('POST', '/layouts', {
      body: {
        title: 'Temp Private Client Draft',
        city: 'Nagpur',
        locality: 'Wardha Road',
        coordinates: { lat: 21.11, lng: 79.05 },
        estimatedPlots: 8,
        asDraft: true,
      },
    });
    assert.equal(tempDraftRes.status, 201, JSON.stringify(tempDraftRes.json));
    const tempDraftId = tempDraftRes.json.data.layout.id;
    assert.equal(tempDraftRes.json.data.layout.status, LAYOUT_STATUS.DRAFT);
    assert.equal(tempDraftRes.json.data.layout.isPrivateDraft, true);

    // Another broker CANNOT delete it
    const illegalDel = await broker2Client.request('DELETE', `/layouts/${tempDraftId}`);
    assert.equal(illegalDel.status, 403);

    // Owning broker CAN delete their private draft
    const legalDel = await freeSellerClient.request('DELETE', `/layouts/${tempDraftId}`);
    assert.equal(legalDel.status, 200);
    assert.equal(legalDel.json.data.deleted, true);

    // 2. Broker2 creates a rich private draft and draws boundary, road, entrance, amenity & plots
    const draftRes = await broker2Client.request('POST', '/layouts', {
      body: {
        title: 'Bavdhan Ridge Private Draft',
        developerName: 'Ridge Infra',
        description: 'Private broker plot draft near Bavdhan for client walkthroughs.',
        city: 'Pune',
        locality: 'Bavdhan',
        coordinates: { lat: 18.5145, lng: 73.7788 }, // within ~50m of Sahyadri Greens to test duplicate flag on submit
        totalAreaSqFt: 42000,
        estimatedPlots: 12,
        amenities: ['Internal Concrete Road', 'Main Gate Arch'],
        asDraft: true,
      },
    });
    assert.equal(draftRes.status, 201);
    const privId = draftRes.json.data.layout.id;

    // Draw overall project boundary + internal road + entrance + park + amenity
    const selfGeo = await broker2Client.request('PATCH', `/layouts/${privId}/seller-geometry`, {
      body: {
        projectBoundary: {
          type: 'Polygon',
          coordinates: [
            [
              [73.778, 18.514],
              [73.78, 18.514],
              [73.78, 18.5155],
              [73.778, 18.5155],
              [73.778, 18.514],
            ],
          ],
        },
        commonAreas: [
          {
            id: 'rd-1',
            type: 'road',
            label: '30 ft Internal Road',
            geometryType: 'LineString',
            coordinates: [
              [73.7782, 18.5145],
              [73.7798, 18.5145],
            ],
          },
          {
            id: 'ent-1',
            type: 'entrance',
            label: 'East Entrance Arch',
            geometryType: 'Point',
            coordinates: [73.7782, 18.5142],
          },
          {
            id: 'am-1',
            type: 'amenity',
            label: 'Clubhouse Zone',
            geometryType: 'Polygon',
            coordinates: [makeSquareGeoJson(8, 18.5142, 73.7785).coordinates[0]],
          },
        ],
      },
    });
    assert.equal(selfGeo.status, 200);
    assert.equal(selfGeo.json.data.layout.commonAreas.length, 3);

    // Draw plot in sq_yd (200 sq yd -> 1800 sq ft)
    const addPlotRes = await broker2Client.request('POST', `/layouts/${privId}/seller-plots`, {
      body: {
        plotNumber: 'B-01',
        areaValue: 200,
        areaUnit: 'sq_yd',
        dimensions: '30 x 60 ft',
        facing: 'east',
        price: 4800000,
        status: PLOT_STATUS.AVAILABLE,
        boundary: makeSquareGeoJson(3, 18.5143, 73.7785),
      },
    });
    assert.equal(addPlotRes.status, 201, JSON.stringify(addPlotRes.json));
    const bPlotId = addPlotRes.json.data.layout.plots[0].id;
    assert.equal(addPlotRes.json.data.layout.plots[0].sizeSqFt, 1800);
    assert.equal(addPlotRes.json.data.layout.plots[0].areaUnit, 'sq_yd');

    // Update plot price & reopen draft
    const updPlot = await broker2Client.request(
      'PATCH',
      `/layouts/${privId}/seller-plots/${bPlotId}`,
      { body: { price: 4950000 } },
    );
    assert.equal(updPlot.status, 200);
    assert.equal(updPlot.json.data.layout.plots[0].price, 4950000);

    // 3. Cross-broker isolation & public/admin invisibility
    const otherRead = await freeSellerClient.request('GET', `/layouts/${privId}`);
    assert.equal(otherRead.status, 403);
    const otherEdit = await freeSellerClient.request('PATCH', `/layouts/${privId}`, {
      body: { title: 'Hijack Title' },
    });
    assert.equal(otherEdit.status, 403);
    const otherAddPlot = await freeSellerClient.request('POST', `/layouts/${privId}/seller-plots`, {
      body: {
        plotNumber: 'X-99',
        sizeSqFt: 1000,
        facing: 'north',
        price: 1000000,
        boundary: makeSquareGeoJson(4, 18.5143, 73.7785),
      },
    });
    assert.equal(otherAddPlot.status, 403);

    const anonClient = new TestClient(baseUrl);
    const pubList = await anonClient.request('GET', '/layouts');
    assert.equal(
      pubList.json.data.layouts.some((l) => l.id === privId),
      false,
      'Private drafts must never appear in public Marketplace searches',
    );
    const adminQueueAll = await adminClient.request('GET', '/layouts/admin/queue?status=all');
    assert.equal(
      adminQueueAll.json.data.layouts.some((l) => l.id === privId),
      false,
      'Private drafts must not enter Admin queue before broker submits for verification',
    );

    // 4. Restricted private client presentation link (no private docs, address, or seller phone leaked)
    const shareEnable = await broker2Client.request('POST', `/layouts/${privId}/client-preview`, {
      body: { enabled: true },
    });
    assert.equal(shareEnable.status, 200);
    const previewToken = shareEnable.json.data.layout.clientPreviewToken;
    assert.ok(previewToken && previewToken.length >= 24);

    const clientView = await anonClient.request('GET', `/layouts/client-preview/${previewToken}`);
    assert.equal(clientView.status, 200);
    assert.equal(clientView.json.data.layout.isClientPreview, true);
    assert.equal(clientView.json.data.layout.isVerifiedPublic, false);
    assert.equal(clientView.json.data.layout.exactAddress, undefined);
    assert.equal(clientView.json.data.layout.sellerContact, undefined);
    assert.equal(clientView.json.data.layout.ownershipDocs, undefined);
    assert.equal(clientView.json.data.layout.plots[0].boundary.type, 'Polygon');

    // Revoking token immediately blocks client link
    await broker2Client.request('POST', `/layouts/${privId}/client-preview`, {
      body: { enabled: false, revoke: true },
    });
    const afterRevoke = await anonClient.request('GET', `/layouts/client-preview/${previewToken}`);
    assert.equal(afterRevoke.status, 404);

    // 5. Submit for UniiHub Verification: requires docs + consent + active Premium plan
    const docUp = await broker2Client.uploadFile({
      buffer: VALID_PDF,
      filename: 'broker-dev-authority.pdf',
      mimeType: 'application/pdf',
      category: FILE_CATEGORIES.OWNERSHIP_DOC,
    });
    assert.equal(docUp.status, 201);

    // Free broker2 cannot submit for public publishing without Premium entitlement
    const freeSubmitTry = await broker2Client.request('POST', `/layouts/${privId}/submit`, {
      body: {
        exactAddress: 'Survey 49/1, Bavdhan Ridge Road, Pune',
        ownershipDocIds: [docUp.json.data.id],
        consentAccepted: true,
      },
    });
    assert.equal(freeSubmitTry.status, 403);

    // Assign Premium to broker2 -> submission succeeds and flags nearby duplicate project!
    const futureIso = new Date(Date.now() + 30 * 86400_000).toISOString();
    await adminClient.request('PATCH', `/plans/admin/users/${broker2User.id}`, {
      body: { tier: PLAN_TIERS.PREMIUM, expiresAt: futureIso },
    });

    const submitRes = await broker2Client.request('POST', `/layouts/${privId}/submit`, {
      body: {
        exactAddress: 'Survey 49/1, Bavdhan Ridge Road, Pune',
        ownershipDocIds: [docUp.json.data.id],
        consentAccepted: true,
      },
    });
    assert.equal(submitRes.status, 200, JSON.stringify(submitRes.json));
    assert.equal(submitRes.json.data.layout.isPrivateDraft, false);
    assert.equal(submitRes.json.data.layout.status, LAYOUT_STATUS.PENDING);
    assert.equal(submitRes.json.data.layout.duplicateFlagged, true);

    // Pending layout STILL does not appear publicly
    const pubWhilePending = await anonClient.request('GET', '/layouts');
    assert.equal(
      pubWhilePending.json.data.layouts.some((l) => l.id === privId),
      false,
    );

    // Admin rejects with reason -> still never public, broker sees reason
    const rejRes = await adminClient.request('PATCH', `/layouts/${privId}/mapping-workflow`, {
      body: {
        mappingStatus: 'rejected',
        note: 'Upload clearer sanctioned layout order matching northern boundary.',
      },
    });
    assert.equal(rejRes.status, 200);
    const pubWhileRejected = await anonClient.request('GET', '/layouts');
    assert.equal(
      pubWhileRejected.json.data.layouts.some((l) => l.id === privId),
      false,
    );

    // Broker resubmits (without burning a second entitlement) -> Admin approves & publishes!
    const resubRes = await broker2Client.request('POST', `/layouts/${privId}/submit`, {
      body: { note: 'Attached clarified boundary notes' },
    });
    assert.equal(resubRes.status, 200);

    const approvePub = await adminClient.request('PATCH', `/layouts/${privId}/mapping-workflow`, {
      body: { mappingStatus: 'published', note: 'Verified documents and boundaries' },
    });
    assert.equal(approvePub.status, 200);
    assert.equal(approvePub.json.data.layout.status, LAYOUT_STATUS.LIVE);

    const pubAfterApprove = await anonClient.request('GET', '/layouts');
    assert.equal(
      pubAfterApprove.json.data.layouts.some((l) => l.id === privId),
      true,
    );

    // 6. Approved layout boundary lock & Revision re-verification workflow
    const directBoundaryChange = await broker2Client.request(
      'PATCH',
      `/layouts/${privId}/seller-geometry`,
      { body: { commonAreas: [] } },
    );
    assert.equal(directBoundaryChange.status, 409);

    const directPlotAdd = await broker2Client.request('POST', `/layouts/${privId}/seller-plots`, {
      body: {
        plotNumber: 'B-02',
        sizeSqFt: 1500,
        facing: 'north',
        price: 4200000,
        boundary: makeSquareGeoJson(5, 18.5143, 73.7785),
      },
    });
    assert.equal(directPlotAdd.status, 409);

    // Broker submits a staged Revision -> live public title/boundaries remain unchanged until Admin approves!
    const revSubmit = await broker2Client.request('POST', `/layouts/${privId}/revisions`, {
      body: {
        title: 'Bavdhan Ridge Verified Phase 1 (Revised)',
        note: 'Updated phase title and north survey corner per revised demarcation',
        submit: true,
      },
    });
    assert.equal(revSubmit.status, 200);
    assert.equal(revSubmit.json.data.layout.hasPendingRevision, true);

    const liveBeforeApprove = await anonClient.request('GET', `/layouts/${privId}`);
    assert.equal(liveBeforeApprove.json.data.layout.title, 'Bavdhan Ridge Private Draft');

    // Admin approves revision -> live layout updates & decisionHistory records audit trail
    const revDecide = await adminClient.request('POST', `/layouts/${privId}/revisions/decide`, {
      body: { decision: 'approve', reason: 'Demarcation revision verified' },
    });
    assert.equal(revDecide.status, 200);
    assert.equal(revDecide.json.data.layout.hasPendingRevision, false);
    assert.ok(revDecide.json.data.layout.decisionHistory.length >= 4);

    const liveAfterApprove = await anonClient.request('GET', `/layouts/${privId}`);
    assert.equal(
      liveAfterApprove.json.data.layout.title,
      'Bavdhan Ridge Verified Phase 1 (Revised)',
    );
  });

  it('blocks linking rejected properties, validates empty/invalid longitude, and resolves map geocode queries', async () => {
    // 1. Create a property as freeSellerClient, submit, and have admin reject it
    const propCreate = await freeSellerClient.request('POST', '/properties', {
      body: {
        title: 'Rejected Plot Listing Wardha Road',
        description: 'Residential plot listing that will be rejected by admin moderation.',
        type: 'plot',
        listingType: 'sale',
        price: 3200000,
        area: 1500,
        city: 'Nagpur',
        locality: 'Wardha Road',
        exactAddress: 'Plot 77, Wardha Road, Nagpur',
        asDraft: true,
      },
    });
    assert.equal(propCreate.status, 201, JSON.stringify(propCreate.json));
    const rejectedPropId = propCreate.json.data.id;

    const { Property } = await import('../src/modules/property/property.model.js');
    await Property.findByIdAndUpdate(rejectedPropId, {
      status: 'rejected',
      rejectionReason: 'Incomplete ownership document scan',
    });

    // Attempting to link a rejected property when creating a plot layout must be rejected (400)
    const linkRejectedRes = await freeSellerClient.request('POST', '/layouts', {
      body: {
        asDraft: true,
        linkedPropertyId: rejectedPropId,
        title: 'Draft Linking Rejected Property',
        city: 'Nagpur',
        locality: 'Wardha Road',
        coordinates: { lat: 21.0845, lng: 79.0642 },
        estimatedPlots: 10,
      },
    });
    assert.equal(linkRejectedRes.status, 400);
    assert.match(linkRejectedRes.json.message, /rejected properties cannot be linked/i);

    // 2. Empty or out-of-range longitude must fail validation cleanly (never coerce "" to 0)
    const emptyLngRes = await freeSellerClient.request('POST', '/layouts', {
      body: {
        asDraft: true,
        title: 'Empty Longitude Layout',
        city: 'Nagpur',
        locality: 'Wardha Road',
        coordinates: { lat: 21.0845, lng: '' },
        estimatedPlots: 10,
      },
    });
    assert.equal(emptyLngRes.status, 400);
    assert.ok(emptyLngRes.json.details?.coordinates);

    const outOfRangeLngRes = await freeSellerClient.request('POST', '/layouts', {
      body: {
        asDraft: true,
        title: 'Out of Range Longitude Layout',
        city: 'Nagpur',
        locality: 'Wardha Road',
        coordinates: { lat: 21.0845, lng: 245.5 },
        estimatedPlots: 10,
      },
    });
    assert.equal(outOfRangeLngRes.status, 400);
    assert.ok(outOfRangeLngRes.json.details?.coordinates);

    // 3. Map geocode search endpoint resolves locality names and direct "lat, lng" coordinate pairs
    const geoLocality = await freeSellerClient.request(
      'GET',
      '/layouts/geocode?q=Wardha%20Road%2C%20Nagpur',
    );
    assert.equal(geoLocality.status, 200);
    assert.ok(geoLocality.json.data.results.length >= 1);
    assert.equal(typeof geoLocality.json.data.results[0].lat, 'number');
    assert.equal(typeof geoLocality.json.data.results[0].lng, 'number');

    const geoCoords = await freeSellerClient.request(
      'GET',
      '/layouts/geocode?q=21.0845,%2079.0642',
    );
    assert.equal(geoCoords.status, 200);
    assert.equal(geoCoords.json.data.results[0].lat, 21.0845);
    assert.equal(geoCoords.json.data.results[0].lng, 79.0642);
  });
});
