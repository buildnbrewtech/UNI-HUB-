import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CONSENT_TERMS_VERSION,
  FILE_CATEGORIES,
  LAYOUT_STATUS,
  LEAD_KINDS,
  MODERATION_STATUS,
  PLAN_TIERS,
  PLOT_STATUS,
  PROPERTY_STATUS,
  ROLES,
  VERIFICATION_STATUS,
} from '@uniihub/shared';
import { connectDB, disconnectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { authService } from '../core/auth/auth.service.js';
import { CrmCustomer } from '../core/crm/customer.model.js';
import { CrmReminder } from '../core/crm/reminder.model.js';
import { FileAsset } from '../core/files/file.model.js';
import { Lead } from '../core/leads/lead.model.js';
import { User } from '../core/users/user.model.js';
import { PlotLayout } from '../modules/property/map/layout.model.js';
import { Plot } from '../modules/property/map/plot.model.js';
import { Property } from '../modules/property/property.model.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../../../');
const webImagesDir = path.join(repoRoot, 'apps', 'web', 'public', 'images');

const DEMO_USERS = [
  {
    key: 'user',
    name: 'Sample Aarav Deshpande',
    email: 'demo.user@uniihub.local',
    phone: '9800000001',
    roles: [ROLES.USER],
  },
  {
    key: 'owner',
    name: 'Sample Sneha Kulkarni',
    email: 'demo.owner@uniihub.local',
    phone: '9800000002',
    roles: [ROLES.OWNER],
  },
  {
    key: 'freeBroker',
    name: 'Sample Vikram Nemade (Nagpur Homes)',
    email: 'demo.freebroker@uniihub.local',
    phone: '9800000003',
    roles: [ROLES.BROKER],
  },
  {
    key: 'premiumBroker',
    name: 'Sample Amit Joshi (Orange City Realty)',
    email: 'demo.premiumbroker@uniihub.local',
    phone: '9800000004',
    roles: [ROLES.BROKER],
    isPremium: true,
  },
  {
    key: 'admin',
    name: 'Sample Demo Admin',
    email: 'demo.admin@uniihub.local',
    phone: '9800000005',
    roles: [ROLES.ADMIN],
  },
];

const DEMO_PROPERTIES = [
  {
    title: 'Sample Residential Plot on Wardha Road',
    type: 'plot',
    listingType: 'sale',
    price: 4250000,
    area: 2000,
    locality: 'Wardha Road',
    exactAddress: 'Plot 12, Sample Green Meadows, Wardha Road, Nagpur',
    lat: 21.0845,
    lng: 79.0642,
    facing: 'east',
    status: PROPERTY_STATUS.LIVE,
    ownerKey: 'premiumBroker',
    imgFiles: ['plot.jpg', 'hero.jpg'],
    description: 'Sample clear-title NA residential plot near Wardha Road metro corridor with 12m paved road.',
  },
  {
    title: 'Sample 3 BHK Sunlit Apartment in Manish Nagar',
    type: 'apartment',
    listingType: 'sale',
    price: 7800000,
    area: 1450,
    bedrooms: 3,
    bathrooms: 3,
    furnishing: 'semi_furnished',
    locality: 'Manish Nagar',
    exactAddress: 'Flat 502, Sample Imperial Crest, Manish Nagar, Nagpur',
    lat: 21.0892,
    lng: 79.0681,
    facing: 'north_east',
    status: PROPERTY_STATUS.LIVE,
    ownerKey: 'premiumBroker',
    imgFiles: ['apartment.jpg', 'interior.jpg', 'interior-2.jpg'],
    description: 'Sample corner 3 BHK apartment with modular kitchen, covered parking, lift, power backup, and park view.',
  },
  {
    title: 'Sample Independent Family House in Dharampeth',
    type: 'house',
    listingType: 'sale',
    price: 12500000,
    area: 2200,
    bedrooms: 4,
    bathrooms: 4,
    furnishing: 'semi_furnished',
    locality: 'Dharampeth',
    exactAddress: 'House 28, Sample West High Court Road, Dharampeth, Nagpur',
    lat: 21.1398,
    lng: 79.0615,
    facing: 'north',
    status: PROPERTY_STATUS.LIVE,
    ownerKey: 'owner',
    imgFiles: ['house-1.jpg', 'interior.jpg', 'interior-2.jpg'],
    description: 'Sample spacious two-storey independent house in quiet residential lane in Dharampeth with compound gate and front garden.',
  },
  {
    title: 'Sample 4 BHK Courtyard Villa on Koradi Road',
    type: 'villa',
    listingType: 'sale',
    price: 18000000,
    area: 3500,
    bedrooms: 4,
    bathrooms: 4,
    furnishing: 'fully_furnished',
    locality: 'Koradi Road',
    exactAddress: 'Villa 7, Sample Palm Enclave, Koradi Road, Nagpur',
    lat: 21.2112,
    lng: 79.0895,
    facing: 'east',
    status: PROPERTY_STATUS.LIVE,
    ownerKey: 'premiumBroker',
    imgFiles: ['villa.jpg', 'interior.jpg', 'hero.jpg'],
    description: 'Sample modern glass-and-stone villa with landscaped lawn, solar backup, and private courtyard.',
  },
  {
    title: 'Sample Commercial Office Suite in Civil Lines',
    type: 'commercial',
    listingType: 'sale',
    price: 14200000,
    area: 1850,
    furnishing: 'semi_furnished',
    locality: 'Civil Lines',
    exactAddress: 'Unit 304, Sample Meridian Business Tower, Civil Lines, Nagpur',
    lat: 21.1538,
    lng: 79.0725,
    facing: 'north_east',
    status: PROPERTY_STATUS.LIVE,
    ownerKey: 'premiumBroker',
    imgFiles: ['commercial.jpg', 'commercial-3.jpg'],
    description: 'Sample Grade-A commercial office space with central AC, lift, and basement parking.',
  },
  {
    title: 'Sample 2 BHK Furnished Flat for Rent in Pratap Nagar',
    type: 'apartment',
    listingType: 'rent',
    price: 24000,
    deposit: 60000,
    area: 1080,
    bedrooms: 2,
    bathrooms: 2,
    furnishing: 'fully_furnished',
    locality: 'Pratap Nagar',
    exactAddress: 'Flat 201, Sample Blossom Residency, Pratap Nagar, Nagpur',
    lat: 21.1145,
    lng: 79.0512,
    facing: 'west',
    status: PROPERTY_STATUS.LIVE,
    ownerKey: 'freeBroker',
    imgFiles: ['apartment-2.jpg', 'interior-2.jpg'],
    description: 'Sample well-ventilated furnished 2 BHK flat ideal for families and working professionals.',
  },
  {
    title: 'Sample 3 BHK Independent House for Rent in Bajaj Nagar',
    type: 'house',
    listingType: 'rent',
    price: 38000,
    deposit: 100000,
    area: 1900,
    bedrooms: 3,
    bathrooms: 3,
    furnishing: 'semi_furnished',
    locality: 'Bajaj Nagar',
    exactAddress: 'Plot 44, Sample Lane 3, Bajaj Nagar, Nagpur',
    lat: 21.1288,
    lng: 79.0588,
    facing: 'east',
    status: PROPERTY_STATUS.LIVE,
    ownerKey: 'owner',
    imgFiles: ['house-2.jpg', 'interior.jpg'],
    description: 'Sample ground-floor 3 BHK independent residence with verandah and car porch.',
  },
  {
    title: 'Sample Retail Showroom for Rent in Sitabuldi',
    type: 'commercial',
    listingType: 'rent',
    price: 65000,
    deposit: 200000,
    area: 1300,
    furnishing: 'unfurnished',
    locality: 'Sitabuldi',
    exactAddress: 'Shop 4, Sample Central Arcade, Sitabuldi, Nagpur',
    lat: 21.1436,
    lng: 79.0806,
    facing: 'south',
    status: PROPERTY_STATUS.LIVE,
    ownerKey: 'freeBroker',
    imgFiles: ['commercial-2.jpg', 'commercial.jpg'],
    description: 'Sample main-road frontage commercial showroom with high footfall near metro station.',
  },
  {
    title: 'Sample 3 BHK Sky-View Apartment in Besa',
    type: 'apartment',
    listingType: 'sale',
    price: 8900000,
    area: 1580,
    bedrooms: 3,
    bathrooms: 3,
    furnishing: 'semi_furnished',
    locality: 'Besa',
    exactAddress: 'Flat 702, Sample Skyline Towers, Besa, Nagpur',
    lat: 21.0842,
    lng: 79.0921,
    facing: 'east',
    status: PROPERTY_STATUS.LIVE,
    ownerKey: 'premiumBroker',
    imgFiles: ['apartment-3.jpg', 'interior.jpg'],
    description: 'Sample corner apartment with wide balcony, clubhouse, intercom security, and visitor parking.',
  },
  {
    title: 'Sample 4 BHK Duplex Villa in Besa',
    type: 'villa',
    listingType: 'sale',
    price: 14500000,
    area: 2800,
    bedrooms: 4,
    bathrooms: 4,
    furnishing: 'semi_furnished',
    locality: 'Besa',
    exactAddress: 'Villa 21, Sample Orchid Greens, Besa, Nagpur',
    lat: 21.0811,
    lng: 79.0888,
    facing: 'east',
    status: PROPERTY_STATUS.LIVE,
    ownerKey: 'premiumBroker',
    imgFiles: ['villa-2.jpg', 'interior-2.jpg'],
    description: 'Sample gated-community duplex villa with teakwood finishes, lawn, and 24-hour perimeter security.',
  },
  {
    title: 'Sample 3 BHK Garden Villa for Rent in Civil Lines',
    type: 'villa',
    listingType: 'rent',
    price: 55000,
    deposit: 165000,
    area: 2600,
    bedrooms: 3,
    bathrooms: 3,
    furnishing: 'fully_furnished',
    locality: 'Civil Lines',
    exactAddress: 'Villa 3, Sample Heritage Court, Civil Lines, Nagpur',
    lat: 21.1561,
    lng: 79.0702,
    facing: 'south_east',
    status: PROPERTY_STATUS.LIVE,
    ownerKey: 'owner',
    imgFiles: ['villa-3.jpg', 'interior.jpg'],
    description: 'Sample quiet residential villa in Civil Lines with private porch, modular kitchen, and garden lawn.',
  },
  {
    title: 'Sample Two-Floor Bungalow in Ramdaspeth',
    type: 'house',
    listingType: 'sale',
    price: 16200000,
    area: 2950,
    bedrooms: 4,
    bathrooms: 4,
    furnishing: 'unfurnished',
    locality: 'Ramdaspeth',
    exactAddress: 'House 11, Sample Central Avenue, Ramdaspeth, Nagpur',
    lat: 21.1355,
    lng: 79.0751,
    facing: 'east',
    status: PROPERTY_STATUS.LIVE,
    ownerKey: 'freeBroker',
    imgFiles: ['house-3.jpg', 'interior-2.jpg'],
    description: 'Sample spacious two-floor bungalow close to schools and hospitals with dual car parking and open terrace.',
  },
  {
    title: 'Sample East-Facing Plot in Jamtha',
    type: 'plot',
    listingType: 'sale',
    price: 3850000,
    area: 1800,
    locality: 'Jamtha',
    exactAddress: 'Plot 52, Sample Green Corridor, Jamtha, Nagpur',
    lat: 21.0285,
    lng: 79.0485,
    facing: 'east',
    status: PROPERTY_STATUS.LIVE,
    ownerKey: 'premiumBroker',
    imgFiles: ['plot.jpg', 'hero.jpg'],
    description: 'Sample residential plot near MIHAN & VCA Stadium with wide internal roads and avenue plantation.',
  },
  {
    title: 'Sample Corner NA Plot in Hingna',
    type: 'plot',
    listingType: 'sale',
    price: 3400000,
    area: 1650,
    locality: 'Hingna',
    exactAddress: 'Plot 19, Sample Lakeview Layout, Hingna, Nagpur',
    lat: 21.0982,
    lng: 79.0182,
    facing: 'north_east',
    status: PROPERTY_STATUS.LIVE,
    ownerKey: 'owner',
    imgFiles: ['plot.jpg', 'villa-2.jpg'],
    description: 'Sample corner residential plot in an NMRDA-sanctioned layout with park frontage and water line ready.',
  },
  {
    title: 'Sample IT Business Suite for Rent on Hingna Road',
    type: 'commercial',
    listingType: 'rent',
    price: 95000,
    deposit: 285000,
    area: 2800,
    furnishing: 'semi_furnished',
    locality: 'Hingna Road',
    exactAddress: 'Suite 501, Sample Tech Plaza, Hingna Road, Nagpur',
    lat: 21.1065,
    lng: 79.0245,
    facing: 'north_east',
    status: PROPERTY_STATUS.LIVE,
    ownerKey: 'owner',
    imgFiles: ['commercial-3.jpg', 'commercial-2.jpg'],
    description: 'Sample modern office suite in a glass-and-sandstone business plaza with reception lobby and basement parking.',
  },
  {
    title: 'Sample Corner Plot in MIHAN Sector',
    type: 'plot',
    listingType: 'sale',
    price: 3600000,
    area: 1650,
    locality: 'MIHAN',
    exactAddress: 'Plot 88, Sample Sector B, MIHAN, Nagpur',
    lat: 21.0598,
    lng: 79.0372,
    facing: 'north',
    status: PROPERTY_STATUS.PENDING,
    ownerKey: 'freeBroker',
    imgFiles: ['plot.jpg', 'villa.jpg'],
    description: 'Sample residential investment plot close to MIHAN SEZ and airport road.',
  },
  {
    title: 'Sample 2 BHK Terrace Apartment in Trimurti Nagar',
    type: 'apartment',
    listingType: 'sale',
    price: 5400000,
    area: 1180,
    bedrooms: 2,
    bathrooms: 2,
    furnishing: 'unfurnished',
    locality: 'Trimurti Nagar',
    exactAddress: 'Flat 403, Sample Sunrise Heights, Trimurti Nagar, Nagpur',
    lat: 21.1162,
    lng: 79.0385,
    facing: 'east',
    status: PROPERTY_STATUS.ON_HOLD,
    ownerKey: 'premiumBroker',
    imgFiles: ['apartment-4.jpg', 'hero.jpg'],
    description: 'Sample 2 BHK apartment with open terrace and solar backup in Trimurti Nagar.',
  },
  {
    title: 'Sample Garden Villa on Hingna Road',
    type: 'villa',
    listingType: 'sale',
    price: 15500000,
    area: 2800,
    bedrooms: 4,
    bathrooms: 4,
    furnishing: 'semi_furnished',
    locality: 'Hingna Road',
    exactAddress: 'Villa 15, Sample Woods County, Hingna Road, Nagpur',
    lat: 21.0965,
    lng: 79.0124,
    facing: 'north_east',
    status: PROPERTY_STATUS.SOLD,
    ownerKey: 'owner',
    imgFiles: ['villa.jpg', 'plot.jpg'],
    description: 'Sample gated community 4 BHK villa with clubhouse access.',
  },
  {
    title: 'Sample 1 BHK Studio for Rent in Sadar',
    type: 'apartment',
    listingType: 'rent',
    price: 16500,
    deposit: 35000,
    area: 680,
    bedrooms: 1,
    bathrooms: 1,
    furnishing: 'fully_furnished',
    locality: 'Sadar',
    exactAddress: 'Flat 104, Sample Residency Lane, Sadar, Nagpur',
    lat: 21.1618,
    lng: 79.0764,
    facing: 'north',
    status: PROPERTY_STATUS.PENDING,
    ownerKey: 'freeBroker',
    imgFiles: ['hero.jpg', 'apartment.jpg'],
    description: 'Sample compact furnished 1 BHK studio apartment near Sadar market.',
  },
];

function assertSafeDevEnvironment() {
  if (process.env.NODE_ENV === 'production') {
    console.error('[seed:demo] REFUSED: Cannot run seed:demo in NODE_ENV=production.');
    process.exit(1);
  }
  const uri = env.mongodbUri || '';
  const isLocal = uri.includes('127.0.0.1') || uri.includes('localhost');
  if (!isLocal || /prod/i.test(uri)) {
    console.error(`[seed:demo] REFUSED: Non-development MONGODB_URI detected (${uri}).`);
    process.exit(1);
  }
}

async function copyImageToStaging(uploaderId, imgFilename, index) {
  await fs.mkdir(env.cloudinaryStagingDir, { recursive: true });
  const srcPath = path.join(webImagesDir, imgFilename);
  const buf = await fs.readFile(srcPath);
  const key = `demo_${index}_${imgFilename}`;
  await fs.writeFile(path.join(env.cloudinaryStagingDir, key), buf);

  return FileAsset.findOneAndUpdate(
    { uploader: uploaderId, storageKey: key },
    {
      $setOnInsert: {
        uploader: uploaderId,
        category: FILE_CATEGORIES.PHOTO,
        visibility: 'moderated_public',
        originalName: `sample-${index}-${imgFilename}`,
        mimeType: 'image/jpeg',
        sizeBytes: buf.length,
        provider: 'cloudinary_staging',
        storageKey: key,
        moderationStatus: MODERATION_STATUS.APPROVED,
      },
    },
    { upsert: true, returnDocument: 'after' },
  );
}

function makeGridPolygon(idx, baseLat = 21.062, baseLng = 79.035) {
  const row = Math.floor(idx / 5);
  const col = idx % 5;
  const dLat = 0.00022;
  const dLng = 0.00025;
  const minLat = baseLat + row * dLat;
  const minLng = baseLng + col * dLng;
  return {
    type: 'Polygon',
    coordinates: [
      [
        [minLng, minLat],
        [minLng + dLng * 0.85, minLat],
        [minLng + dLng * 0.85, minLat + dLat * 0.85],
        [minLng, minLat + dLat * 0.85],
        [minLng, minLat],
      ],
    ],
  };
}

async function clearDemoData() {
  const demoEmails = DEMO_USERS.map((u) => u.email);
  const users = await User.find({ email: { $in: demoEmails } }).select('_id');
  const userIds = users.map((u) => u._id);

  const demoLayouts = await PlotLayout.find({
    $or: [{ seller: { $in: userIds } }, { title: /^Sample / }],
  }).select('_id');
  const layoutIds = demoLayouts.map((l) => l._id);

  await Plot.deleteMany({ layout: { $in: layoutIds } });
  await PlotLayout.deleteMany({ _id: { $in: layoutIds } });
  await Property.deleteMany({ $or: [{ owner: { $in: userIds } }, { title: /^Sample / }] });
  await Lead.deleteMany({ $or: [{ seller: { $in: userIds } }, { buyer: { $in: userIds } }] });
  await CrmCustomer.deleteMany({ seller: { $in: userIds } });
  await CrmReminder.deleteMany({ seller: { $in: userIds } });
  await FileAsset.deleteMany({ uploader: { $in: userIds }, storageKey: /^demo_/ });
  await User.deleteMany({ _id: { $in: userIds } });

  console.log(`[seed:demo:clear] Removed demo data (${userIds.length} demo accounts & linked records).`);
}

async function runSeed() {
  const demoPassword = process.env.DEMO_USER_PASSWORD;
  if (!demoPassword || demoPassword.length < 8) {
    console.error(
      '[seed:demo] Missing DEMO_USER_PASSWORD in .env (minimum 8 chars). Set it in apps/api/.env and retry.',
    );
    process.exit(1);
  }

  const passwordHash = await authService.hashPassword(demoPassword);
  const userMap = {};

  for (const spec of DEMO_USERS) {
    let doc = await User.findOne({ email: spec.email });
    if (!doc) {
      doc = await User.create({
        name: spec.name,
        email: spec.email,
        phone: spec.phone,
        passwordHash,
        roles: spec.roles,
        mobileVerified: true,
        city: 'Nagpur',
        identityVerification: { status: VERIFICATION_STATUS.VERIFIED },
        ...(spec.isPremium && {
          plan: {
            tier: PLAN_TIERS.PREMIUM,
            startedAt: new Date(),
            expiresAt: new Date(Date.now() + 30 * 86400_000),
            assignedBy: 'system',
            note: 'Demo Premium broker',
          },
        }),
      });
    }
    userMap[spec.key] = doc;
  }

  const seededProperties = [];
  for (let i = 0; i < DEMO_PROPERTIES.length; i += 1) {
    const p = DEMO_PROPERTIES[i];
    const ownerDoc = userMap[p.ownerKey];
    let existing = await Property.findOne({ title: p.title, owner: ownerDoc._id });
    if (!existing) {
      const photoAssets = [];
      for (let j = 0; j < p.imgFiles.length; j += 1) {
        const asset = await copyImageToStaging(ownerDoc._id, p.imgFiles[j], `${i + 1}_${j + 1}`);
        photoAssets.push(asset._id);
      }
      existing = await Property.create({
        owner: ownerDoc._id,
        listedByRole: ownerDoc.roles.includes(ROLES.BROKER) ? ROLES.BROKER : ROLES.OWNER,
        title: p.title,
        description: p.description,
        type: p.type,
        listingType: p.listingType,
        price: p.price,
        deposit: p.deposit ?? null,
        furnishing: p.furnishing || 'unfurnished',
        availableFrom: p.listingType === 'rent' ? new Date(Date.now() + 7 * 86400_000) : null,
        city: 'Nagpur',
        locality: p.locality,
        exactAddress: p.exactAddress,
        coordinates: { lat: p.lat, lng: p.lng },
        area: p.area,
        bedrooms: p.bedrooms ?? null,
        bathrooms: p.bathrooms ?? null,
        facing: p.facing,
        photos: photoAssets,
        status: p.status,
        verification: {
          documents: { status: VERIFICATION_STATUS.VERIFIED },
          siteVisit: { status: VERIFICATION_STATUS.VERIFIED },
        },
        sellerConsent: {
          accepted: true,
          acceptedAt: new Date(),
          termsVersion: CONSENT_TERMS_VERSION,
        },
        expiresAt:
          p.status === PROPERTY_STATUS.LIVE
            ? new Date(Date.now() + 15 * 86400_000)
            : null,
      });
    }
    seededProperties.push(existing);
  }

  // 1 Plot Layout with 20 plots
  const premBroker = userMap.premiumBroker;
  let layout = await PlotLayout.findOne({ title: 'Sample MIHAN Greens Plotted Enclave', seller: premBroker._id });
  if (!layout) {
    layout = await PlotLayout.create({
      seller: premBroker._id,
      title: 'Sample MIHAN Greens Plotted Enclave',
      description: 'Sample residential plotted layout near MIHAN Nagpur with 12m internal roads and landscaped park.',
      city: 'Nagpur',
      locality: 'MIHAN',
      exactAddress: 'Sample Survey 102, MIHAN Outer Ring Road, Nagpur 441108',
      coordinates: { lat: 21.062, lng: 79.035 },
      totalAreaSqFt: 42000,
      estimatedPlots: 20,
      status: LAYOUT_STATUS.LIVE,
      sellerConsent: {
        accepted: true,
        acceptedAt: new Date(),
        termsVersion: CONSENT_TERMS_VERSION,
      },
      approvedAt: new Date(),
    });
    premBroker.layoutUsedAt = new Date();
    await premBroker.save();

    for (let i = 0; i < 20; i += 1) {
      const plotNum = `P-${String(i + 1).padStart(2, '0')}`;
      const status =
        i % 7 === 0 ? PLOT_STATUS.SOLD : i % 5 === 0 ? PLOT_STATUS.ON_HOLD : PLOT_STATUS.AVAILABLE;
      await Plot.create({
        layout: layout._id,
        plotNumber: plotNum,
        sizeSqFt: 1200 + (i % 4) * 250,
        facing: i % 2 === 0 ? 'east' : 'north',
        price: 3600000 + (i % 4) * 450000,
        status,
        boundary: makeGridPolygon(i),
      });
    }
  }

  // CRM Leads, Customers, Visits, and Reminders (idempotent)
  const buyerDoc = userMap.user;
  const firstProp = seededProperties[0];
  const existingLead = await Lead.findOne({ property: firstProp._id, buyer: buyerDoc._id });
  if (!existingLead) {
    const cust = await CrmCustomer.findOneAndUpdate(
      { seller: premBroker._id, buyer: buyerDoc._id },
      {
        $setOnInsert: {
          seller: premBroker._id,
          buyer: buyerDoc._id,
          source: 'platform_enquiry',
          name: 'Enquirer #DEMO01',
          linkedProperties: [firstProp._id],
        },
      },
      { upsert: true, returnDocument: 'after' },
    );

    const lead1 = await Lead.create({
      property: firstProp._id,
      buyer: buyerDoc._id,
      seller: premBroker._id,
      customer: cust._id,
      kind: LEAD_KINDS.SITE_VISIT,
      preferredVisitDate: new Date(Date.now() + 2 * 86400_000),
      preferredVisitSlot: 'morning',
      visitStatus: 'confirmed',
      stage: 'site_visit_scheduled',
      message: 'Sample enquiry: interested in visiting the Wardha Road plot this weekend.',
      activities: [{ type: 'lead.created', summary: 'Sample site visit request created' }],
    });

    await CrmReminder.create({
      seller: premBroker._id,
      lead: lead1._id,
      customer: cust._id,
      title: 'Sample follow-up: confirm Saturday site visit',
      dueAt: new Date(Date.now() + 24 * 3600_000),
    });
  }

  console.log('[seed:demo] Demo seed complete (4 accounts + admin, 12 Nagpur properties, 1 layout with 20 plots, CRM sample).');
}

async function main() {
  assertSafeDevEnvironment();
  await connectDB();
  try {
    if (process.argv.includes('--clear')) {
      await clearDemoData();
    } else {
      await runSeed();
    }
  } finally {
    await disconnectDB();
  }
}

main().catch((err) => {
  console.error('[seed:demo] Failed:', err.message);
  process.exit(1);
});
