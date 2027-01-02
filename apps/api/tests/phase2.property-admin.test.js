import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import {
  CONSENT_TERMS_VERSION,
  FILE_CATEGORIES,
  PROPERTY_STATUS,
  ROLES,
  VERIFICATION_STATUS,
} from '@uniihub/shared';

const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'uniihub-p2-'));
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-phase2-property-admin';
process.env.OTP_DEV_ECHO = 'true';
process.env.OTP_RESEND_COOLDOWN_SECONDS = '1';
process.env.CLIENT_ORIGIN = 'http://localhost:5173';
process.env.PRIVATE_STORAGE_DIR = path.join(tmpRoot, 'private');
process.env.CLOUDINARY_STAGING_DIR = path.join(tmpRoot, 'cloudinary-staging');
process.env.PRIVATE_LINK_TTL_SECONDS = '60';
process.env.CLOUDINARY_CLOUD_NAME = '';
process.env.CLOUDINARY_API_KEY = '';
process.env.CLOUDINARY_API_SECRET = '';
process.env.PRIVATE_S3_ENDPOINT = '';
process.env.BREVO_API_KEY = '';
process.env.BREVO_SENDER_EMAIL = '';

const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { buildStorageConfig } = await import('../src/config/env.js');
const { createApp } = await import('../src/app.js');
const { privateStorageAdapter } = await import('../src/core/files/privateStorage.adapter.js');
const { authService } = await import('../src/core/auth/auth.service.js');
const { User } = await import('../src/core/users/user.model.js');
const { Property } = await import('../src/modules/property/property.model.js');

// Valid magic-byte sample buffers
const VALID_PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 0x11),
]);
const VALID_PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n', 'ascii');
const FAKE_HTML_BYTES = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');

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

  async request(method, urlPath, { body, raw = false } = {}) {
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

    const fullUrl = urlPath.startsWith('/api/v1')
      ? `${this.baseUrl.replace(/\/api\/v1$/, '')}${urlPath}`
      : `${this.baseUrl}${urlPath}`;

    const res = await fetch(fullUrl, { method, headers, body: payloadBody });
    this.updateCookies(res);
    if (raw) {
      return { status: res.status, buffer: Buffer.from(await res.arrayBuffer()), headers: res.headers };
    }
    return { status: res.status, json: await res.json().catch(() => null) };
  }

  async uploadFile({ buffer, filename, mimeType, category }) {
    const fd = new FormData();
    fd.append('file', new Blob([buffer], { type: mimeType }), filename);
    fd.append('category', category);
    return this.request('POST', '/files/upload', { body: fd });
  }
}

describe('Phase 2 — Property, Files, Privacy Protection, User Features & Admin Suite', () => {
  let server;
  let baseUrl;
  let adminClient;
  let sellerClient;
  let seller2Client;
  let buyerClient;
  let sellerUser;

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
    const uri = process.env.TEST_MONGODB_URI_P2 || `${host}/uniihub_test_p2`;
    await connectDB(uri);
    await mongoose.connection.db.dropDatabase();

    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    // Seed admin directly (since public admin registration is forbidden)
    await User.create({
      name: 'Chief Admin',
      email: 'admin@p2.test',
      phone: '9000000099',
      mobileVerified: true,
      passwordHash: await authService.hashPassword('adminpass123'),
      roles: [ROLES.ADMIN],
    });

    adminClient = new TestClient(baseUrl);
    const adminLogin = await adminClient.request('POST', '/auth/login', {
      body: { identifier: 'admin@p2.test', password: 'adminpass123' },
    });
    assert.equal(adminLogin.status, 200);

    sellerClient = new TestClient(baseUrl);
    sellerUser = await registerViaOtp(sellerClient, {
      name: 'Secret Seller Name',
      email: 'secretseller@p2.test',
      phone: '9888811111',
      role: ROLES.OWNER,
    });

    seller2Client = new TestClient(baseUrl);
    await registerViaOtp(seller2Client, {
      name: 'Second Broker',
      email: 'broker2@p2.test',
      phone: '9888822222',
      role: ROLES.BROKER,
    });

    buyerClient = new TestClient(baseUrl);
    await registerViaOtp(buyerClient, {
      name: 'Priya Buyer',
      email: 'buyer@p2.test',
      phone: '9888833333',
      role: ROLES.USER,
    });

    // Configure buyer preferences so match alerts and /properties/matches trigger
    const prefRes = await buyerClient.request('PATCH', '/users/me/preferences', {
      body: {
        user: {
          intent: 'rent',
          preferredCities: ['Pune'],
          preferredLocalities: ['Baner'],
          propertyTypes: ['apartment'],
          budgetMin: 15000,
          budgetMax: 40000,
          furnishing: 'semi_furnished',
          alertFrequency: 'instant',
        },
      },
    });
    assert.equal(prefRes.status, 200);
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.db.dropDatabase();
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
    await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
  });

  let photoAsset;
  let brochureAsset;
  let ownershipDocAsset;
  let identityDocAsset;
  let rentPropId;
  let rentShareSlug;
  let salePropId;

  it('validates file magic bytes/sizes, keeps media non-public until admin approval, and enforces short-lived private doc links', async () => {
    // 1. Spoofed HTML bytes disguised as .png must be rejected
    const spoofed = await sellerClient.uploadFile({
      buffer: FAKE_HTML_BYTES,
      filename: 'evil.png',
      mimeType: 'image/png',
      category: FILE_CATEGORIES.PHOTO,
    });
    assert.equal(spoofed.status, 400);

    // 2. Real PDF disguised with .png extension must be rejected
    const mismatchExt = await sellerClient.uploadFile({
      buffer: VALID_PDF,
      filename: 'disguised.png',
      mimeType: 'application/pdf',
      category: FILE_CATEGORIES.IDENTITY_DOC,
    });
    assert.equal(mismatchExt.status, 400);

    // 3. Oversized photo (> 5 MB) must be rejected with 413
    const hugePng = Buffer.concat([VALID_PNG, Buffer.alloc(5 * 1024 * 1024 + 100, 0)]);
    const tooLarge = await sellerClient.uploadFile({
      buffer: hugePng,
      filename: 'huge.png',
      mimeType: 'image/png',
      category: FILE_CATEGORIES.PHOTO,
    });
    assert.equal(tooLarge.status, 413);

    // 4. Upload valid photo & brochure -> pending moderation -> hidden from public
    const upPhoto = await sellerClient.uploadFile({
      buffer: VALID_PNG,
      filename: 'living-room.png',
      mimeType: 'image/png',
      category: FILE_CATEGORIES.PHOTO,
    });
    assert.equal(upPhoto.status, 201);
    photoAsset = upPhoto.json.data;
    assert.equal(photoAsset.moderationStatus, 'pending');

    const anonClient = new TestClient(baseUrl);
    const anonBeforeApprove = await anonClient.request('GET', photoAsset.url, { raw: true });
    assert.equal(anonBeforeApprove.status, 404, 'Unapproved photo must not be public');

    const sellerPreview = await sellerClient.request('GET', photoAsset.url, { raw: true });
    assert.equal(sellerPreview.status, 200, 'Uploader can preview own pending photo');

    const upBrochure = await sellerClient.uploadFile({
      buffer: VALID_PDF,
      filename: 'floorplan.pdf',
      mimeType: 'application/pdf',
      category: FILE_CATEGORIES.BROCHURE,
    });
    assert.equal(upBrochure.status, 201);
    brochureAsset = upBrochure.json.data;

    // 5. Private identity & ownership docs: short-lived authenticated links ONLY for uploader & admin
    const upOwnDoc = await sellerClient.uploadFile({
      buffer: VALID_PDF,
      filename: 'sale-deed.pdf',
      mimeType: 'application/pdf',
      category: FILE_CATEGORIES.OWNERSHIP_DOC,
    });
    assert.equal(upOwnDoc.status, 201);
    ownershipDocAsset = upOwnDoc.json.data;
    assert.equal(ownershipDocAsset.url, undefined, 'Private doc must never expose a public URL');

    const upIdDoc = await sellerClient.uploadFile({
      buffer: VALID_PNG,
      filename: 'aadhaar-masked.png',
      mimeType: 'image/png',
      category: FILE_CATEGORIES.IDENTITY_DOC,
    });
    assert.equal(upIdDoc.status, 201);
    identityDocAsset = upIdDoc.json.data;

    // Other user cannot mint a private link
    const buyerLinkTry = await buyerClient.request(
      'POST',
      `/files/private/${ownershipDocAsset.id}/link`,
      { body: {} },
    );
    assert.equal(buyerLinkTry.status, 403);

    // Uploader can mint & download
    const sellerLink = await sellerClient.request(
      'POST',
      `/files/private/${ownershipDocAsset.id}/link`,
      { body: {} },
    );
    assert.equal(sellerLink.status, 200);
    assert.ok(sellerLink.json.data.url.includes('sig='));

    const sellerDownload = await sellerClient.request('GET', sellerLink.json.data.url, {
      raw: true,
    });
    assert.equal(sellerDownload.status, 200);
    assert.equal(sellerDownload.buffer.subarray(0, 5).toString('ascii'), '%PDF-');

    // Buyer cannot use seller's signed URL even if leaked
    const hijackedDownload = await buyerClient.request('GET', sellerLink.json.data.url, {
      raw: true,
    });
    assert.equal(hijackedDownload.status, 403);

    // Expired link is rejected
    const expiredUrl = sellerLink.json.data.url.replace(/expires=\d+/, 'expires=1000');
    const expiredTry = await sellerClient.request('GET', expiredUrl, { raw: true });
    assert.equal(expiredTry.status, 403);

    // Admin can also mint & inspect private doc
    const adminLink = await adminClient.request(
      'POST',
      `/files/private/${ownershipDocAsset.id}/link`,
      { body: {} },
    );
    assert.equal(adminLink.status, 200);
    const adminDownload = await adminClient.request('GET', adminLink.json.data.url, { raw: true });
    assert.equal(adminDownload.status, 200);
  });

  it('blocks contact details in text, supports draft -> pending with recorded seller consent, and verifies identity/docs/site-visit', async () => {
    // Reject phone/email/URL in listing text
    const phoneInDesc = await sellerClient.request('POST', '/properties', {
      body: {
        title: 'Nice 2BHK in Baner',
        description: 'Call me directly at 98888 11111 for zero brokerage deal.',
        type: 'apartment',
        listingType: 'rent',
        price: 28000,
        city: 'Pune',
        locality: 'Baner',
        exactAddress: 'Flat 402, Emerald Towers, Baner Road',
        consentAccepted: true,
      },
    });
    assert.equal(phoneInDesc.status, 400);

    // Reject submission without seller contact-sharing consent
    const missingConsent = await sellerClient.request('POST', '/properties', {
      body: {
        title: 'Modern 2BHK Apartment',
        description: 'Bright airy two-bedroom apartment close to parks and schools.',
        type: 'apartment',
        listingType: 'rent',
        price: 28000,
        city: 'Pune',
        locality: 'Baner',
        exactAddress: 'Flat 402, Emerald Towers, Baner Road',
        consentAccepted: false,
      },
    });
    assert.equal(missingConsent.status, 400);

    // Save as draft WITHOUT consent works
    const draftRes = await sellerClient.request('POST', '/properties', {
      body: {
        title: 'Modern 2BHK Apartment',
        asDraft: true,
      },
    });
    assert.equal(draftRes.status, 201);
    assert.equal(draftRes.json.data.status, PROPERTY_STATUS.DRAFT);
    rentPropId = draftRes.json.data.id;
    rentShareSlug = draftRes.json.data.shareSlug;

    // Submit draft -> pending with full fields, media, private docs, and consent
    const submitRes = await sellerClient.request('PATCH', `/properties/${rentPropId}`, {
      body: {
        description: 'Bright airy two-bedroom apartment close to parks and schools.',
        type: 'apartment',
        listingType: 'rent',
        price: 28000,
        deposit: 75000,
        furnishing: 'semi_furnished',
        availableFrom: '2027-01-15',
        city: 'Pune',
        locality: 'Baner',
        exactAddress: 'Flat 402, Emerald Towers, Baner Road',
        coordinates: { lat: 18.559, lng: 73.7868 },
        area: 1050,
        bedrooms: 2,
        bathrooms: 2,
        facing: 'east',
        photoIds: [photoAsset.id],
        brochureId: brochureAsset.id,
        ownershipDocIds: [ownershipDocAsset.id],
        consentAccepted: true,
        submit: true,
      },
    });
    assert.equal(submitRes.status, 200);
    assert.equal(submitRes.json.data.status, PROPERTY_STATUS.PENDING);
    assert.equal(submitRes.json.data.sellerConsent.accepted, true);
    assert.equal(submitRes.json.data.sellerConsent.termsVersion, CONSENT_TERMS_VERSION);
    assert.ok(submitRes.json.data.sellerConsent.acceptedAt);

    // Submit & verify seller identity KYC + property document & site-visit checks
    const subId = await sellerClient.request('POST', '/verification/identity', {
      body: { fileId: identityDocAsset.id },
    });
    assert.equal(subId.status, 200);

    const revId = await adminClient.request(
      'PATCH',
      `/verification/admin/users/${sellerUser.id}/identity`,
      { body: { status: VERIFICATION_STATUS.VERIFIED, note: 'KYC matched' } },
    );
    assert.equal(revId.status, 200);

    const docCheck = await adminClient.request('PATCH', `/properties/${rentPropId}/verification`, {
      body: { checkType: 'documents', status: VERIFICATION_STATUS.VERIFIED },
    });
    assert.equal(docCheck.status, 200);

    const visitCheck = await adminClient.request('PATCH', `/properties/${rentPropId}/verification`, {
      body: { checkType: 'siteVisit', status: VERIFICATION_STATUS.VERIFIED },
    });
    assert.equal(visitCheck.status, 200);

    // Approve listing -> goes LIVE, approves photos/brochure, triggers match alert for buyer
    const approveRes = await adminClient.request('PATCH', `/properties/${rentPropId}/status`, {
      body: { status: PROPERTY_STATUS.LIVE },
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.json.data.status, PROPERTY_STATUS.LIVE);
    assert.ok(approveRes.json.data.expiresAt, '15-day expiry timestamp must be set');

    // Photo & brochure are now publicly downloadable
    const anonClient = new TestClient(baseUrl);
    const publicPhoto = await anonClient.request('GET', photoAsset.url, { raw: true });
    assert.equal(publicPhoto.status, 200);
    const publicBrochure = await anonClient.request('GET', brochureAsset.url, { raw: true });
    assert.equal(publicBrochure.status, 200);
  });

  it('never leaks phone, owner name, email, coordinates, or exact address in any public or share-link response', async () => {
    // Create a second live listing so we can also test compare
    const create2 = await seller2Client.request('POST', '/properties', {
      body: {
        title: 'Spacious 3BHK Villa',
        description: 'Independent three-bedroom villa in gated green community.',
        type: 'villa',
        listingType: 'sale',
        price: 14500000,
        city: 'Pune',
        locality: 'Wakad',
        exactAddress: 'Villa 9, Palm Meadows, Datta Mandir Road',
        coordinates: { lat: 18.598, lng: 73.765 },
        area: 2100,
        bedrooms: 3,
        consentAccepted: true,
      },
    });
    assert.equal(create2.status, 201);
    salePropId = create2.json.data.id;
    await adminClient.request('PATCH', `/properties/${salePropId}/status`, {
      body: { status: PROPERTY_STATUS.LIVE },
    });

    const anonClient = new TestClient(baseUrl);

    function assertZeroPiiLeak(item, label) {
      const serialized = JSON.stringify(item);
      assert.equal(item.city, 'Pune', `${label}: city should be visible`);
      assert.ok(item.locality, `${label}: locality should be visible`);
      assert.equal(item.exactAddress, undefined, `${label}: exactAddress must be stripped`);
      assert.equal(item.address, undefined, `${label}: address must be stripped`);
      assert.equal(item.coordinates, undefined, `${label}: coordinates must be stripped`);
      assert.equal(item.owner, undefined, `${label}: owner must be stripped`);
      assert.equal(item.sellerAccount, undefined, `${label}: sellerAccount must be stripped`);
      assert.equal(item.ownershipDocs, undefined, `${label}: ownershipDocs must be stripped`);
      assert.ok(!serialized.includes('Secret Seller Name'), `${label}: leaked seller name`);
      assert.ok(!serialized.includes('secretseller@p2.test'), `${label}: leaked seller email`);
      assert.ok(!serialized.includes('9888811111'), `${label}: leaked seller phone`);
      assert.ok(!serialized.includes('Emerald Towers'), `${label}: leaked exactAddress`);
      assert.ok(!serialized.includes('18.559'), `${label}: leaked latitude`);
    }

    const listRes = await anonClient.request('GET', '/properties?city=Pune&listingType=rent');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.json.data.items.length, 1);
    assertZeroPiiLeak(listRes.json.data.items[0], 'public list');
    assert.deepEqual(listRes.json.data.items[0].verificationBadges, {
      mobile: true,
      identity: true,
      documents: true,
      siteVisit: true,
    });

    const detailAnon = await anonClient.request('GET', `/properties/${rentPropId}`);
    assert.equal(detailAnon.status, 200);
    assertZeroPiiLeak(detailAnon.json.data, 'anonymous detail');

    const detailBuyer = await buyerClient.request('GET', `/properties/${rentPropId}`);
    assert.equal(detailBuyer.status, 200);
    assertZeroPiiLeak(detailBuyer.json.data, 'buyer detail');

    const shareRes = await anonClient.request('GET', `/properties/share/${rentShareSlug}`);
    assert.equal(shareRes.status, 200);
    assertZeroPiiLeak(shareRes.json.data, 'shareable link');

    const matchesRes = await buyerClient.request('GET', '/properties/matches');
    assert.equal(matchesRes.status, 200);
    assert.equal(matchesRes.json.data.length, 1);
    assertZeroPiiLeak(matchesRes.json.data[0], 'buyer matches');

    const compareRes = await buyerClient.request(
      'GET',
      `/properties/compare?ids=${rentPropId},${salePropId}`,
    );
    assert.equal(compareRes.status, 200);
    assert.equal(compareRes.json.data.length, 2);
    assertZeroPiiLeak(compareRes.json.data[0], 'compare');
  });

  it('delivers match alerts, shortlist, contact-guarded enquiries & site visits, and fake-listing reports', async () => {
    // Buyer received match alert notification when rentPropId went live
    const notifs = await buyerClient.request('GET', '/notifications');
    assert.equal(notifs.status, 200);
    assert.ok(notifs.json.data.items.some((n) => n.type === 'match_alert'));

    // Shortlist add / list / remove
    const addSl = await buyerClient.request('POST', `/properties/${rentPropId}/shortlist`, {
      body: {},
    });
    assert.equal(addSl.status, 201);
    const listSl = await buyerClient.request('GET', '/properties/shortlist');
    assert.equal(listSl.json.data.length, 1);
    const remSl = await buyerClient.request('DELETE', `/properties/${rentPropId}/shortlist`);
    assert.equal(remSl.status, 200);

    // Enquiry with phone number in message is blocked
    const leakLead = await buyerClient.request('POST', `/properties/${rentPropId}/enquiries`, {
      body: { kind: 'enquiry', message: 'Text me on 9888833333 please' },
    });
    assert.equal(leakLead.status, 400);

    // Valid site visit request
    const visitLead = await buyerClient.request('POST', `/properties/${rentPropId}/enquiries`, {
      body: {
        kind: 'site_visit',
        preferredVisitDate: '2027-01-20',
        preferredVisitSlot: 'morning',
        message: 'Would like to inspect the apartment with family.',
      },
    });
    assert.equal(visitLead.status, 201);
    const leadId = visitLead.json.data.id;

    // Seller sees enquiry without buyer's phone/email/name
    const sellerLeads = await sellerClient.request('GET', '/leads/received');
    assert.equal(sellerLeads.status, 200);
    assert.equal(sellerLeads.json.data.length, 1);
    const leadStr = JSON.stringify(sellerLeads.json.data[0]);
    assert.ok(!leadStr.includes('9888833333'));
    assert.ok(!leadStr.includes('buyer@p2.test'));

    // Seller reply smuggling phone number is blocked
    const badReply = await sellerClient.request('PATCH', `/leads/${leadId}/respond`, {
      body: { sellerReply: 'Sure, call me on 9888811111' },
    });
    assert.equal(badReply.status, 400);

    // Clean seller reply + confirm site visit
    const goodReply = await sellerClient.request('PATCH', `/leads/${leadId}/respond`, {
      body: {
        sellerReply: 'Confirmed for morning slot, looking forward.',
        visitStatus: 'confirmed',
      },
    });
    assert.equal(goodReply.status, 200);
    assert.equal(goodReply.json.data.visitStatus, 'confirmed');
  });

  it('enforces re-approval on important edits, 15-day expiry & reconfirm, status transitions, consent withdrawal, duplicates, reports & audit logs', async () => {
    // 1. Important edit (price change) on LIVE listing sends it back to PENDING for re-approval
    const editPrice = await sellerClient.request('PATCH', `/properties/${rentPropId}`, {
      body: { price: 29500 },
    });
    assert.equal(editPrice.status, 200);
    assert.equal(editPrice.json.data.status, PROPERTY_STATUS.PENDING);
    assert.equal(editPrice.json.data.isReapproval, true);
    assert.ok(editPrice.json.data.changedFields.includes('price'));

    // Public can no longer see it while pending re-approval
    const hiddenDuringReapproval = await buyerClient.request('GET', `/properties/${rentPropId}`);
    assert.equal(hiddenDuringReapproval.status, 404);

    // Admin re-approves
    const reapprove = await adminClient.request('PATCH', `/properties/${rentPropId}/status`, {
      body: { status: PROPERTY_STATUS.LIVE },
    });
    assert.equal(reapprove.status, 200);

    // 2. 15-day expiry sweep & seller reconfirm
    await Property.updateOne(
      { _id: rentPropId },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } },
    );
    const sweepRes = await adminClient.request('POST', '/properties/admin/expire-sweep', {
      body: {},
    });
    assert.equal(sweepRes.status, 200);
    assert.equal(sweepRes.json.data.expiredCount, 1);

    const expiredPublic = await buyerClient.request('GET', `/properties/${rentPropId}`);
    assert.equal(expiredPublic.status, 404);

    const reconfirmRes = await sellerClient.request('POST', `/properties/${rentPropId}/reconfirm`, {
      body: {},
    });
    assert.equal(reconfirmRes.status, 200);
    assert.equal(reconfirmRes.json.data.status, PROPERTY_STATUS.LIVE);

    // 3. Seller transitions: live -> on_hold -> live, and rejects marking rental as sold
    const holdRes = await sellerClient.request('PATCH', `/properties/${rentPropId}/seller-status`, {
      body: { status: PROPERTY_STATUS.ON_HOLD },
    });
    assert.equal(holdRes.status, 200);
    assert.equal(holdRes.json.data.status, PROPERTY_STATUS.ON_HOLD);

    const resumeRes = await sellerClient.request(
      'PATCH',
      `/properties/${rentPropId}/seller-status`,
      { body: { status: PROPERTY_STATUS.LIVE } },
    );
    assert.equal(resumeRes.status, 200);

    const invalidSoldOnRent = await sellerClient.request(
      'PATCH',
      `/properties/${rentPropId}/seller-status`,
      { body: { status: PROPERTY_STATUS.SOLD } },
    );
    assert.equal(invalidSoldOnRent.status, 400);

    // 4. Duplicate detection when another listing uses same normalized fingerprint
    const dupCreate = await seller2Client.request('POST', '/properties', {
      body: {
        title: 'Duplicate 2BHK Baner',
        description: 'Another broker posting the exact same flat in Emerald Towers.',
        type: 'apartment',
        listingType: 'rent',
        price: 30000,
        city: 'Pune',
        locality: 'Baner',
        exactAddress: 'Flat 402, Emerald Towers, Baner Road',
        area: 1050,
        bedrooms: 2,
        consentAccepted: true,
      },
    });
    assert.equal(dupCreate.status, 201);
    assert.equal(dupCreate.json.data.duplicateFlagged, true);

    const dupQueue = await adminClient.request('GET', '/properties/admin/duplicates');
    assert.equal(dupQueue.status, 200);
    assert.equal(dupQueue.json.data.length, 1);

    const rejectDup = await adminClient.request(
      'PATCH',
      `/properties/admin/duplicates/${dupCreate.json.data.id}`,
      { body: { action: 'reject', reason: 'Confirmed duplicate listing' } },
    );
    assert.equal(rejectDup.status, 200);
    assert.equal(rejectDup.json.data.status, PROPERTY_STATUS.REJECTED);

    // 5. Seller withdraws consent -> listing immediately hidden from public
    const withdraw = await sellerClient.request(
      'POST',
      `/properties/${rentPropId}/withdraw-consent`,
      { body: {} },
    );
    assert.equal(withdraw.status, 200);
    assert.equal(withdraw.json.data.isHiddenByConsent, true);
    const hiddenAfterWithdraw = await buyerClient.request('GET', `/properties/${rentPropId}`);
    assert.equal(hiddenAfterWithdraw.status, 404);

    // 6. Fake-listing report on salePropId -> Admin resolves, rejects listing & blocks seller2
    const reportRes = await buyerClient.request('POST', `/properties/${salePropId}/reports`, {
      body: {
        reason: 'fake_listing',
        details: 'Photos do not match the actual villa location in Wakad.',
      },
    });
    assert.equal(reportRes.status, 201);

    const dupReport = await buyerClient.request('POST', `/properties/${salePropId}/reports`, {
      body: {
        reason: 'fake_listing',
        details: 'Duplicate report while open.',
      },
    });
    assert.equal(dupReport.status, 409);

    const resolveRep = await adminClient.request(
      'PATCH',
      `/properties/admin/reports/${reportRes.json.data.id}`,
      {
        body: {
          status: 'resolved',
          rejectListing: true,
          blockSeller: true,
          note: 'Confirmed fake listing; seller blocked',
        },
      },
    );
    assert.equal(resolveRep.status, 200);

    const seller2BlockedCheck = await seller2Client.request('GET', '/auth/me');
    assert.equal(seller2BlockedCheck.status, 403);

    // 7. Activity logs recorded all sensitive actions
    const auditRes = await adminClient.request('GET', '/audit');
    assert.equal(auditRes.status, 200);
    const actions = auditRes.json.data.map((a) => a.action);
    assert.ok(actions.includes('file.private_link_issued'));
    assert.ok(actions.includes('property.approved'));
    assert.ok(actions.includes('property.expired_sweep'));
    assert.ok(actions.includes('user.blocked'));
  });

  it('refuses production startup without Cloudinary & Private S3 and performs signed S3 PUT/GET round-trips', async () => {
    // Missing credentials in production must refuse startup
    assert.throws(
      () => buildStorageConfig({ NODE_ENV: 'production' }),
      /Production startup refused/,
    );

    // Partial credentials (Cloudinary without Private S3) must also refuse startup
    assert.throws(
      () =>
        buildStorageConfig({
          NODE_ENV: 'production',
          CLOUDINARY_CLOUD_NAME: 'demo',
          CLOUDINARY_API_KEY: 'key',
          CLOUDINARY_API_SECRET: 'secret',
        }),
      /PRIVATE_S3_BUCKET/,
    );

    // Full credentials pass startup check
    const validCfg = buildStorageConfig({
      NODE_ENV: 'production',
      CLOUDINARY_CLOUD_NAME: 'demo',
      CLOUDINARY_API_KEY: 'key',
      CLOUDINARY_API_SECRET: 'secret',
      PRIVATE_S3_ENDPOINT: 'https://s3.ap-south-1.amazonaws.com',
      PRIVATE_S3_REGION: 'ap-south-1',
      PRIVATE_S3_BUCKET: 'uniihub-private',
      PRIVATE_S3_ACCESS_KEY_ID: 'AKIAEXAMPLE',
      PRIVATE_S3_SECRET_ACCESS_KEY: 'secret-example',
    });
    assert.equal(validCfg.cloudinary.enabled, true);
    assert.equal(validCfg.privateS3.enabled, true);

    // Verify AWS4-HMAC-SHA256 PUT & GET against an in-memory S3 mock HTTP server
    const bucketStore = new Map();
    const s3Server = http.createServer((req, res) => {
      assert.match(req.headers.authorization || '', /^AWS4-HMAC-SHA256 Credential=AKIA_TEST\//);
      assert.ok(req.headers['x-amz-content-sha256']);
      assert.ok(req.headers['x-amz-date']);
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        if (req.method === 'PUT') {
          bucketStore.set(req.url, Buffer.concat(chunks));
          res.writeHead(200);
          res.end();
        } else if (req.method === 'GET') {
          const data = bucketStore.get(req.url);
          if (!data) {
            res.writeHead(404);
            res.end();
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/pdf' });
          res.end(data);
        }
      });
    });

    await new Promise((resolve) => s3Server.listen(0, '127.0.0.1', resolve));
    const s3Override = {
      enabled: true,
      endpoint: `http://127.0.0.1:${s3Server.address().port}`,
      region: 'ap-south-1',
      bucket: 'uniihub-private-docs',
      accessKeyId: 'AKIA_TEST',
      secretAccessKey: 'SECRET_TEST',
    };

    try {
      const uploaded = await privateStorageAdapter.upload({
        buffer: VALID_PDF,
        mimeType: 'application/pdf',
        category: FILE_CATEGORIES.OWNERSHIP_DOC,
        ext: '.pdf',
        s3Override,
      });
      assert.equal(uploaded.provider, 'private_s3');
      assert.match(uploaded.storageKey, /^private\/ownership_doc\/.+\.pdf$/);

      const downloaded = await privateStorageAdapter.readBuffer(uploaded, s3Override);
      assert.deepEqual(downloaded, VALID_PDF);
    } finally {
      await new Promise((resolve) => s3Server.close(resolve));
    }
  });

  it('serves local_staging and cross-format image uploads with cross-origin resource policy headers', async () => {
    const { FileAsset } = await import('../src/core/files/file.model.js');

    // 1. WhatsApp/Windows cross-format image upload (WEBP magic bytes saved with .jpeg extension)
    const validWebp = Buffer.concat([
      Buffer.from('RIFF', 'ascii'),
      Buffer.from([0x24, 0x00, 0x00, 0x00]),
      Buffer.from('WEBP', 'ascii'),
      Buffer.alloc(32, 0x22),
    ]);
    const crossImgRes = await sellerClient.uploadFile({
      buffer: validWebp,
      filename: 'whatsapp-property.jpeg',
      mimeType: 'image/jpeg',
      category: FILE_CATEGORIES.PHOTO,
    });
    assert.equal(crossImgRes.status, 201, JSON.stringify(crossImgRes.json));
    assert.equal(crossImgRes.json.data.mimeType, 'image/webp');

    // 2. Image brochure upload (JPG/PNG/WEBP site plan or floor plan)
    const imgBrochureRes = await sellerClient.uploadFile({
      buffer: VALID_PNG,
      filename: 'floorplan-image.png',
      mimeType: 'image/png',
      category: FILE_CATEGORIES.BROCHURE,
    });
    assert.equal(imgBrochureRes.status, 201, JSON.stringify(imgBrochureRes.json));

    // 3. Approve media and verify legacy `local_staging` provider + Cross-Origin-Resource-Policy header
    const mediaId = crossImgRes.json.data.id;
    await FileAsset.findByIdAndUpdate(mediaId, {
      $set: { provider: 'local_staging', moderationStatus: 'approved' },
    });

    const anonClient = new TestClient(baseUrl);
    const served = await anonClient.request('GET', `/files/media/${mediaId}`, { raw: true });
    assert.equal(served.status, 200);
    assert.equal(served.headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.equal(served.headers.get('content-type'), 'image/webp');
    assert.deepEqual(served.buffer, validWebp);
  });
});
