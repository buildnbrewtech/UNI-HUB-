import crypto from 'node:crypto';
import {
  ALL_COMMON_AREA_TYPES,
  ALL_MAPPING_WORKFLOW_STATUSES,
  CONSENT_TERMS_VERSION,
  FILE_CATEGORIES,
  LAYOUT_STATUS,
  MAPPING_WORKFLOW_STATUS,
  MAX_PLOTS_PER_LAYOUT,
  MODERATION_STATUS,
  PLOT_AREA_UNITS,
  PLOT_HOLD_REQUEST_STATUS,
  PLOT_STATUS,
  PROPERTY_STATUS,
  ROLES,
  UNLOCK_TARGET_TYPES,
  VERIFICATION_STATUS,
  convertPlotAreaToSqFt,
  isAnyAdmin,
  validateAdminLayoutDecision,
  validateGeoJsonPolygon,
  validateLayoutRequest,
  validatePlotHoldRequest,
  validatePlotInput,
} from '@uniihub/shared';
import { env } from '../../../config/env.js';
import { adminService } from '../../../core/admin/index.js';
import { auditService } from '../../../core/audit/index.js';
import { filesService } from '../../../core/files/index.js';
import { leadsService } from '../../../core/leads/index.js';
import { notificationService } from '../../../core/notifications/index.js';
import { paymentsService } from '../../../core/payments/index.js';
import { plansService } from '../../../core/plans/index.js';
import { ApiError } from '../../../utils/ApiError.js';
import { Property } from '../property.model.js';
import { PlotLayout } from './layout.model.js';
import { Plot } from './plot.model.js';

const SELLER_POPULATE =
  'name email phone roles mobileVerified identityVerification plan layoutUsedAt isBlocked isActive';
const FILE_POPULATE = 'category visibility originalName mimeType sizeBytes moderationStatus';
const MAX_PRIVATE_DRAFTS_PER_SELLER = 15;

const isAdmin = (user) => isAnyAdmin(user);
const sellerIdOf = (layout) => String(layout.seller?._id ?? layout.seller ?? '');
const isLayoutSeller = (user, layout) => Boolean(user) && sellerIdOf(layout) === user.id;

const LOCALITY_GAZETTEER = [
  { label: 'Nagpur, Maharashtra, India', lat: 21.1458, lng: 79.0882, keys: ['nagpur'] },
  { label: 'Wardha Road, Nagpur, Maharashtra', lat: 21.0845, lng: 79.0642, keys: ['wardha road', 'wardha rd'] },
  { label: 'MIHAN, Nagpur, Maharashtra', lat: 21.0598, lng: 79.0372, keys: ['mihan'] },
  { label: 'Jamtha, Wardha Road, Nagpur', lat: 21.0285, lng: 79.0485, keys: ['jamtha'] },
  { label: 'Manish Nagar, Nagpur, Maharashtra', lat: 21.0892, lng: 79.0681, keys: ['manish nagar'] },
  { label: 'Besa, Nagpur, Maharashtra', lat: 21.0842, lng: 79.0921, keys: ['besa'] },
  { label: 'Dharampeth, Nagpur, Maharashtra', lat: 21.1398, lng: 79.0615, keys: ['dharampeth'] },
  { label: 'Civil Lines, Nagpur, Maharashtra', lat: 21.1538, lng: 79.0725, keys: ['civil lines'] },
  { label: 'Sitabuldi, Nagpur, Maharashtra', lat: 21.1436, lng: 79.0806, keys: ['sitabuldi'] },
  { label: 'Sadar, Nagpur, Maharashtra', lat: 21.1618, lng: 79.0764, keys: ['sadar'] },
  { label: 'Ramdaspeth, Nagpur, Maharashtra', lat: 21.1355, lng: 79.0751, keys: ['ramdaspeth'] },
  { label: 'Pratap Nagar, Nagpur, Maharashtra', lat: 21.1145, lng: 79.0512, keys: ['pratap nagar'] },
  { label: 'Bajaj Nagar, Nagpur, Maharashtra', lat: 21.1288, lng: 79.0588, keys: ['bajaj nagar'] },
  { label: 'Trimurti Nagar, Nagpur, Maharashtra', lat: 21.1162, lng: 79.0385, keys: ['trimurti nagar'] },
  { label: 'Hingna Road, Nagpur, Maharashtra', lat: 21.1065, lng: 79.0245, keys: ['hingna', 'hingna road'] },
  { label: 'Koradi Road, Nagpur, Maharashtra', lat: 21.2112, lng: 79.0895, keys: ['koradi', 'koradi road'] },
  { label: 'Pune, Maharashtra, India', lat: 18.5204, lng: 73.8567, keys: ['pune'] },
  { label: 'Baner, Pune, Maharashtra', lat: 18.559, lng: 73.7868, keys: ['baner'] },
  { label: 'Bavdhan, Pune, Maharashtra', lat: 18.5142, lng: 73.7785, keys: ['bavdhan'] },
  { label: 'Wakad, Pune, Maharashtra', lat: 18.5987, lng: 73.7654, keys: ['wakad'] },
  { label: 'Mumbai, Maharashtra, India', lat: 19.076, lng: 72.8777, keys: ['mumbai', 'bombay'] },
  { label: 'Bengaluru, Karnataka, India', lat: 12.9716, lng: 77.5946, keys: ['bengaluru', 'bangalore'] },
  { label: 'Hyderabad, Telangana, India', lat: 17.385, lng: 78.4867, keys: ['hyderabad'] },
  { label: 'New Delhi, Delhi, India', lat: 28.6139, lng: 77.209, keys: ['delhi', 'new delhi'] },
  { label: 'Chennai, Tamil Nadu, India', lat: 13.0827, lng: 80.2707, keys: ['chennai'] },
  { label: 'Ahmedabad, Gujarat, India', lat: 23.0225, lng: 72.5714, keys: ['ahmedabad'] },
  { label: 'Indore, Madhya Pradesh, India', lat: 22.7196, lng: 75.8577, keys: ['indore'] },
  { label: 'Bhopal, Madhya Pradesh, India', lat: 23.2599, lng: 77.4126, keys: ['bhopal'] },
  { label: 'Jaipur, Rajasthan, India', lat: 26.9124, lng: 75.7873, keys: ['jaipur'] },
];

async function resolveValidLinkedProperty(sellerId, rawLinkedPropertyId) {
  if (!rawLinkedPropertyId) return null;
  const idStr = String(rawLinkedPropertyId).trim();
  if (!idStr) return null;
  if (!/^[a-fA-F0-9]{24}$/.test(idStr)) {
    throw ApiError.badRequest('Invalid linked property ID');
  }
  const prop = await Property.findOne({ _id: idStr, owner: sellerId }).select('status').lean();
  if (!prop) {
    throw ApiError.badRequest('Linked property not found in your account');
  }
  if (prop.status === PROPERTY_STATUS.REJECTED) {
    throw ApiError.badRequest('Rejected properties cannot be linked to a plot layout');
  }
  return prop._id;
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

async function findDuplicateLocationMatches({
  excludeLayoutId = null,
  city = '',
  locality = '',
  title = '',
  coordinates = null,
}) {
  const matches = [];
  const cleanCity = String(city || '').trim();
  const cleanLocality = String(locality || '').trim();
  const normTitle = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const hasCoords =
    coordinates &&
    Number.isFinite(Number(coordinates.lat)) &&
    Number.isFinite(Number(coordinates.lng));

  const layoutFilter = {
    status: { $nin: [LAYOUT_STATUS.DRAFT, LAYOUT_STATUS.REJECTED] },
    isPrivateDraft: { $ne: true },
    ...(excludeLayoutId && { _id: { $ne: excludeLayoutId } }),
    ...(cleanCity && { city: new RegExp(`^${cleanCity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }),
  };

  const candidates = await PlotLayout.find(layoutFilter)
    .select('title city locality coordinates')
    .limit(60)
    .lean();

  for (const c of candidates) {
    const dist =
      hasCoords && c.coordinates?.lat != null && c.coordinates?.lng != null
        ? haversineMeters(
            Number(coordinates.lat),
            Number(coordinates.lng),
            Number(c.coordinates.lat),
            Number(c.coordinates.lng),
          )
        : null;
    const cNormTitle = String(c.title || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    const sameTitleAndArea =
      normTitle.length >= 5 &&
      cNormTitle === normTitle &&
      String(c.locality || '').toLowerCase() === cleanLocality.toLowerCase();

    if ((dist !== null && dist <= 350) || sameTitleAndArea) {
      matches.push({
        kind: 'layout',
        refId: String(c._id),
        title: c.title,
        locality: `${c.locality}, ${c.city}`,
        distanceMeters: dist,
      });
    }
  }

  if (hasCoords && cleanCity) {
    const propCandidates = await Property.find({
      type: 'plot',
      status: { $nin: ['draft', 'rejected'] },
      city: new RegExp(`^${cleanCity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
      'coordinates.lat': { $ne: null },
    })
      .select('title city locality coordinates')
      .limit(40)
      .lean();

    for (const p of propCandidates) {
      const dist = haversineMeters(
        Number(coordinates.lat),
        Number(coordinates.lng),
        Number(p.coordinates.lat),
        Number(p.coordinates.lng),
      );
      if (dist <= 250) {
        matches.push({
          kind: 'property',
          refId: String(p._id),
          title: p.title,
          locality: `${p.locality}, ${p.city}`,
          distanceMeters: dist,
        });
      }
    }
  }

  return matches.slice(0, 10);
}

function sanitizeCommonAreas(commonAreas = []) {
  if (!Array.isArray(commonAreas) || commonAreas.length > 100) {
    throw ApiError.badRequest('commonAreas must be an array of at most 100 items');
  }
  return commonAreas.map((area, idx) => {
    if (!ALL_COMMON_AREA_TYPES.includes(area.type)) {
      throw ApiError.badRequest(`Invalid common area type: ${area.type}`);
    }
    const geometryType = ['Polygon', 'LineString', 'Point'].includes(area.geometryType)
      ? area.geometryType
      : 'Polygon';
    if (geometryType === 'Polygon') {
      const polyErr = validateGeoJsonPolygon({
        type: 'Polygon',
        coordinates: area.coordinates,
      });
      if (polyErr) throw ApiError.badRequest(`Common area "${area.label || area.type}": ${polyErr}`);
    } else if (geometryType === 'LineString') {
      if (!Array.isArray(area.coordinates) || area.coordinates.length < 2) {
        throw ApiError.badRequest('Road / LineString must contain at least 2 [lng, lat] points');
      }
    } else if (geometryType === 'Point') {
      if (!Array.isArray(area.coordinates) || area.coordinates.length < 2) {
        throw ApiError.badRequest('Entrance / Point must contain [lng, lat] coordinates');
      }
    }
    return {
      id: String(area.id || `ca-${Date.now()}-${idx}`),
      type: area.type,
      label: String(area.label || area.type).trim().slice(0, 80),
      geometryType,
      coordinates: area.coordinates,
    };
  });
}

function assertBrokerCanDirectlyEditLayout(seller, layout) {
  if (!isLayoutSeller(seller, layout)) {
    throw ApiError.forbidden('You can only access or modify your own plot layouts');
  }
  if (layout.status === LAYOUT_STATUS.LIVE || layout.approvedAt) {
    throw ApiError.conflict(
      'Official approved layouts cannot be modified directly. Create and submit a revision for UniiHub Admin re-verification.',
    );
  }
  const editableWorkflowStates = [
    MAPPING_WORKFLOW_STATUS.DRAFT,
    MAPPING_WORKFLOW_STATUS.DOCUMENTS_REQUIRED,
    MAPPING_WORKFLOW_STATUS.REJECTED,
  ];
  if (
    layout.status !== LAYOUT_STATUS.DRAFT &&
    !layout.isPrivateDraft &&
    !editableWorkflowStates.includes(layout.mappingStatus)
  ) {
    throw ApiError.conflict(
      'This layout has been submitted for UniiHub verification and cannot be edited directly while under review.',
    );
  }
}

function appendDecision(layout, { actor, action, status = '', reason = '' }) {
  const actorRole = isAdmin(actor) ? 'admin' : 'provider';
  layout.decisionHistory = [
    ...(layout.decisionHistory || []),
    {
      actorId: actor?.id || null,
      actorRole,
      action,
      status,
      reason: String(reason || '').trim().slice(0, 800),
      at: new Date(),
    },
  ];
}

function computePlotSvgMap(plots = []) {
  const allPts = [];
  for (const p of plots) {
    const ring = p.boundary?.coordinates?.[0] || [];
    for (const pt of ring) {
      allPts.push([Number(pt[0]), Number(pt[1])]);
    }
  }
  if (!allPts.length) return new Map();

  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of allPts) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  const spanLng = Math.max(maxLng - minLng, 1e-6);
  const spanLat = Math.max(maxLat - minLat, 1e-6);
  const pad = 50;
  const width = 900;
  const height = 500;
  const scale = Math.min(width / spanLng, height / spanLat);
  const offsetX = pad + (width - spanLng * scale) / 2;
  const offsetY = pad + (height - spanLat * scale) / 2;

  const out = new Map();
  for (const p of plots) {
    const ring = p.boundary?.coordinates?.[0] || [];
    const svgPoints = ring.map(([lng, lat]) => [
      Math.round((offsetX + (Number(lng) - minLng) * scale) * 10) / 10,
      // Invert Y so north is up in SVG
      Math.round((offsetY + (maxLat - Number(lat)) * scale) * 10) / 10,
    ]);
    out.set(String(p._id ?? p.id), svgPoints);
  }
  return out;
}

function serializePlot(plot, svgPoints, { canSeeFullMap, viewerId, isSellerOrAdmin }) {
  const base = {
    id: plot.id,
    layoutId: String(plot.layout),
    plotNumber: plot.plotNumber,
    sizeSqFt: plot.sizeSqFt,
    areaValue: plot.areaValue ?? plot.sizeSqFt,
    areaUnit: plot.areaUnit || PLOT_AREA_UNITS.SQ_FT,
    dimensions: plot.dimensions || '',
    facing: plot.facing,
    price: plot.price,
    status: plot.status,
    notes: plot.notes || '',
    svgPoints: svgPoints || [],
    hold: {
      status: plot.hold?.status || PLOT_HOLD_REQUEST_STATUS.NONE,
      expiresAt: plot.hold?.expiresAt || null,
      requestedByMe: Boolean(
        viewerId && plot.hold?.requestedBy && String(plot.hold.requestedBy) === viewerId,
      ),
      heldByMe: Boolean(
        viewerId && plot.hold?.heldBy && String(plot.hold.heldBy) === viewerId,
      ),
      ...(isSellerOrAdmin && {
        requestedBy: plot.hold?.requestedBy ? String(plot.hold.requestedBy) : null,
        requestNote: plot.hold?.requestNote || '',
        heldBy: plot.hold?.heldBy ? String(plot.hold.heldBy) : null,
      }),
    },
  };

  if (canSeeFullMap) {
    base.boundary = plot.boundary;
  }

  return base;
}

function serializeLayout(
  layout,
  plots = [],
  { viewer = null, unlocked = false, clientPreview = false, isFeatured = false } = {},
) {
  const adminView = !clientPreview && isAdmin(viewer);
  const sellerView = !clientPreview && isLayoutSeller(viewer, layout);
  const canSeeFullMap = adminView || sellerView || unlocked || clientPreview;
  const consentActive = Boolean(layout.sellerConsent?.accepted && !layout.isHiddenByConsent);
  const canSeeContacts = !clientPreview && (adminView || sellerView || unlocked) && consentActive;

  const sellerDoc = layout.seller && layout.seller._id ? layout.seller : null;
  const listedByRole = sellerDoc?.roles?.includes(ROLES.BROKER) ? ROLES.BROKER : ROLES.OWNER;

  const approvedPhotos = (layout.photos || [])
    .filter(
      (f) =>
        f &&
        (adminView || sellerView || f.moderationStatus === MODERATION_STATUS.APPROVED),
    )
    .map((f) => ({
      id: String(f._id ?? f.id),
      url: `/api/v1/files/media/${String(f._id ?? f.id)}`,
      originalName: f.originalName,
      moderationStatus: f.moderationStatus,
    }));

  const brochureObj =
    layout.brochure && layout.brochure._id
      ? !clientPreview &&
        (adminView || sellerView || layout.brochure.moderationStatus === MODERATION_STATUS.APPROVED)
        ? {
            id: layout.brochure.id,
            originalName: layout.brochure.originalName,
            url: `/api/v1/files/media/${String(layout.brochure._id ?? layout.brochure.id)}`,
            moderationStatus: layout.brochure.moderationStatus,
          }
        : null
      : null;

  const svgMap = computePlotSvgMap(plots);
  const serializedPlots = plots.map((p) =>
    serializePlot(p, svgMap.get(String(p._id ?? p.id)), {
      canSeeFullMap,
      viewerId: viewer?.id || null,
      isSellerOrAdmin: adminView || sellerView,
    }),
  );

  const prices = serializedPlots.map((p) => Number(p.price)).filter((n) => Number.isFinite(n) && n > 0);
  const sizes = serializedPlots
    .map((p) => Number(p.sizeSqFt))
    .filter((n) => Number.isFinite(n) && n > 0);

  const counts = {
    total: serializedPlots.length,
    available: serializedPlots.filter((p) => p.status === PLOT_STATUS.AVAILABLE).length,
    on_hold: serializedPlots.filter((p) => p.status === PLOT_STATUS.ON_HOLD).length,
    reserved: serializedPlots.filter((p) => p.status === PLOT_STATUS.RESERVED).length,
    booked: serializedPlots.filter((p) => p.status === PLOT_STATUS.BOOKED).length,
    sold: serializedPlots.filter((p) => p.status === PLOT_STATUS.SOLD).length,
    unavailable: serializedPlots.filter((p) => p.status === PLOT_STATUS.UNAVAILABLE).length,
  };

  const isPrivateDraft = Boolean(
    layout.isPrivateDraft || layout.status === LAYOUT_STATUS.DRAFT,
  );

  const out = {
    id: layout.id,
    requestCode: layout.requestCode || '',
    linkedProperty: layout.linkedProperty ? String(layout.linkedProperty) : null,
    title: layout.title,
    developerName: layout.developerName || '',
    description: layout.description,
    city: layout.city,
    locality: layout.locality,
    amenities: Array.isArray(layout.amenities) ? layout.amenities : [],
    totalAreaSqFt: layout.totalAreaSqFt,
    estimatedPlots: layout.estimatedPlots,
    photos: approvedPhotos,
    priceRange: prices.length
      ? { min: Math.min(...prices), max: Math.max(...prices) }
      : null,
    areaRange: sizes.length
      ? { min: Math.min(...sizes), max: Math.max(...sizes) }
      : null,
    status: layout.status,
    isFeatured: Boolean(isFeatured),
    isPrivateDraft,
    isVerifiedPublic: layout.status === LAYOUT_STATUS.LIVE && !isPrivateDraft,
    isClientPreview: Boolean(clientPreview),
    mappingStatus:
      layout.mappingStatus ||
      (layout.status === LAYOUT_STATUS.LIVE
        ? MAPPING_WORKFLOW_STATUS.PUBLISHED
        : layout.status === LAYOUT_STATUS.DRAFT
          ? MAPPING_WORKFLOW_STATUS.DRAFT
          : layout.status === LAYOUT_STATUS.REJECTED
            ? MAPPING_WORKFLOW_STATUS.REJECTED
            : MAPPING_WORKFLOW_STATUS.SUBMITTED),
    ...(adminView || sellerView
      ? {
          adminReviewNote: layout.adminReviewNote || '',
          providerReviewNote: layout.providerReviewNote || '',
        }
      : {}),
    mappingStartedAt: layout.mappingStartedAt || null,
    mappingCompletedAt: layout.mappingCompletedAt || null,
    providerConfirmedAt: layout.providerConfirmedAt || null,
    publishedAt: layout.publishedAt || null,
    ...(!clientPreview ? { shareSlug: layout.shareSlug } : {}),
    holdHours: layout.holdHours || env.plotHoldHours,
    listedByRole,
    verificationBadges: {
      mobile: Boolean(sellerDoc?.mobileVerified),
      identity: sellerDoc?.identityVerification?.status === VERIFICATION_STATUS.VERIFIED,
      documents: Boolean(layout.approvedAt),
      siteVisit: layout.status === LAYOUT_STATUS.LIVE,
    },
    brochure: brochureObj,
    counts,
    plots: serializedPlots,
    createdAt: layout.createdAt,
    updatedAt: layout.updatedAt,
    contactProtected: !canSeeFullMap || clientPreview,
    contactUnlocked: unlocked,
    isOwnerView: sellerView || adminView,
    mapMode: canSeeFullMap ? 'satellite' : 'plain_svg',
    unlockEligible:
      !clientPreview &&
      !adminView &&
      !sellerView &&
      !unlocked &&
      layout.status === LAYOUT_STATUS.LIVE &&
      !layout.isHiddenByConsent &&
      Boolean(layout.sellerConsent?.accepted),
  };

  if (canSeeFullMap) {
    if (!clientPreview) {
      out.exactAddress = layout.exactAddress;
    }
    out.coordinates = layout.coordinates;
    out.projectBoundary = layout.projectBoundary?.coordinates?.length ? layout.projectBoundary : null;
    out.commonAreas = Array.isArray(layout.commonAreas) ? layout.commonAreas : [];
  }

  if (canSeeContacts && sellerDoc) {
    out.sellerContact = {
      name: sellerDoc.name,
      phone: sellerDoc.phone,
      email: sellerDoc.email,
      listedByRole,
    };
  }

  if (adminView || sellerView) {
    out.rejectionReason = layout.rejectionReason || '';
    out.isHiddenByConsent = Boolean(layout.isHiddenByConsent);
    out.sellerConsent = layout.sellerConsent;
    out.entitlementReserved = Boolean(layout.entitlementReserved);
    out.clientPreviewEnabled = Boolean(layout.clientPreviewEnabled);
    out.clientPreviewToken = layout.clientPreviewEnabled ? layout.clientPreviewToken : null;
    out.duplicateFlagged = Boolean(layout.duplicateFlagged);
    out.duplicateMatches = layout.duplicateMatches || [];
    out.decisionHistory = layout.decisionHistory || [];
    out.pendingRevision = layout.pendingRevision || null;
    out.hasPendingRevision = Boolean(layout.pendingRevision?.status === 'submitted');
    out.ownershipDocs = (layout.ownershipDocs || []).map((d) => ({
      id: d.id,
      originalName: d.originalName,
    }));
  }

  if (adminView && sellerDoc) {
    out.sellerAccount = {
      id: sellerDoc.id,
      name: sellerDoc.name,
      email: sellerDoc.email,
      phone: sellerDoc.phone,
      roles: sellerDoc.roles,
      mobileVerified: Boolean(sellerDoc.mobileVerified),
      kycStatus: sellerDoc.identityVerification?.status || VERIFICATION_STATUS.NONE,
    };
  }

  return out;
}

export const plotMapService = {
  async expireStalePlotHolds(layoutId = null) {
    const filter = {
      status: PLOT_STATUS.ON_HOLD,
      'hold.expiresAt': { $ne: null, $lte: new Date() },
    };
    if (layoutId) filter.layout = layoutId;
    const res = await Plot.updateMany(filter, {
      $set: {
        status: PLOT_STATUS.AVAILABLE,
        'hold.status': PLOT_HOLD_REQUEST_STATUS.EXPIRED,
        'hold.releasedAt': new Date(),
      },
    });
    return { expiredHoldsCount: res.modifiedCount || 0 };
  },

  async requestLayout(seller, input = {}) {
    const isDraft = Boolean(input.asDraft || input.isPrivateDraft);
    const errors = validateLayoutRequest({ ...input, asDraft: isDraft });
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    let brochureId = null;
    if (input.brochureId) {
      const bAsset = await filesService.findOwnedAssets(
        seller.id,
        [input.brochureId],
        FILE_CATEGORIES.BROCHURE,
      );
      brochureId = bAsset[0]._id;
    }

    let ownershipDocIds = [];
    if (input.ownershipDocIds?.length) {
      const docs = await filesService.findOwnedAssets(
        seller.id,
        input.ownershipDocIds,
        FILE_CATEGORIES.OWNERSHIP_DOC,
      );
      ownershipDocIds = docs.map((d) => d._id);
    }

    let photoIds = [];
    if (input.photoIds?.length) {
      if (input.photoIds.length > 15) {
        throw ApiError.badRequest('A project can have at most 15 photos');
      }
      const pDocs = await filesService.findOwnedAssets(
        seller.id,
        input.photoIds,
        FILE_CATEGORIES.PHOTO,
      );
      photoIds = pDocs.map((d) => d._id);
    }

    if (isDraft) {
      const existingDrafts = await PlotLayout.countDocuments({
        seller: seller.id,
        status: LAYOUT_STATUS.DRAFT,
      });
      if (existingDrafts >= MAX_PRIVATE_DRAFTS_PER_SELLER) {
        throw ApiError.badRequest(
          `Maximum ${MAX_PRIVATE_DRAFTS_PER_SELLER} private draft layouts reached. Delete or submit an existing draft first.`,
        );
      }
    } else {
      // Public submission enforces Premium + once-per-account layout entitlement atomically
      await plansService.reserveOncePerAccountLayout(seller.id, Number(input.estimatedPlots));
    }

    const holdHoursRaw = Number(input.holdHours);
    const holdHours =
      Number.isFinite(holdHoursRaw) && holdHoursRaw >= 1 && holdHoursRaw <= 168
        ? holdHoursRaw
        : env.plotHoldHours;

    const coords = {
      lat: Number(input.coordinates.lat),
      lng: Number(input.coordinates.lng),
    };

    const duplicateMatches = isDraft
      ? []
      : await findDuplicateLocationMatches({
          city: input.city,
          locality: input.locality,
          title: input.title,
          coordinates: coords,
        });

    const linkedPropertyId = await resolveValidLinkedProperty(seller.id, input.linkedPropertyId);

    const layout = await PlotLayout.create({
      seller: seller.id,
      linkedProperty: linkedPropertyId,
      title: String(input.title).trim(),
      developerName: String(input.developerName || '').trim(),
      description: String(input.description || '').trim(),
      city: String(input.city).trim(),
      locality: String(input.locality).trim(),
      exactAddress: String(input.exactAddress || '').trim(),
      coordinates: coords,
      ...(input.projectBoundary && {
        projectBoundary: {
          type: 'Polygon',
          coordinates: [
            input.projectBoundary.coordinates[0].map(([lng, lat]) => [Number(lng), Number(lat)]),
          ],
        },
      }),
      ...(Array.isArray(input.commonAreas) && {
        commonAreas: sanitizeCommonAreas(input.commonAreas),
      }),
      amenities: Array.isArray(input.amenities)
        ? input.amenities.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 30)
        : [],
      totalAreaSqFt:
        input.totalAreaSqFt != null && input.totalAreaSqFt !== ''
          ? Number(input.totalAreaSqFt)
          : null,
      estimatedPlots: Number(input.estimatedPlots ?? 10),
      photos: photoIds,
      brochure: brochureId,
      ownershipDocs: ownershipDocIds,
      holdHours,
      isPrivateDraft: isDraft,
      entitlementReserved: !isDraft,
      duplicateFlagged: duplicateMatches.length > 0,
      duplicateMatches,
      status: isDraft ? LAYOUT_STATUS.DRAFT : LAYOUT_STATUS.PENDING,
      mappingStatus: isDraft ? MAPPING_WORKFLOW_STATUS.DRAFT : MAPPING_WORKFLOW_STATUS.SUBMITTED,
      decisionHistory: [
        {
          actorId: seller.id,
          actorRole: 'provider',
          action: isDraft ? 'private_draft_created' : 'submitted_for_verification',
          status: isDraft ? MAPPING_WORKFLOW_STATUS.DRAFT : MAPPING_WORKFLOW_STATUS.SUBMITTED,
          reason: '',
          at: new Date(),
        },
      ],
      sellerConsent: {
        accepted: Boolean(input.consentAccepted),
        acceptedAt: input.consentAccepted ? new Date() : null,
        termsVersion: CONSENT_TERMS_VERSION,
        withdrawnAt: null,
      },
      isHiddenByConsent: false,
    });

    if (!isDraft) {
      await notificationService.create({
        userId: seller.id,
        type: 'verification_update',
        title: `Plot mapping request submitted: ${layout.title}`,
        body: 'Your plot mapping request has been submitted for UniiHub verification.',
        link: '/dashboard',
      });
    }

    await auditService.record({
      actor: seller,
      action: isDraft ? 'layout.draft_saved' : 'layout.requested',
      targetType: 'PlotLayout',
      targetId: layout.id,
      summary: `${isDraft ? 'Saved private draft' : 'Submitted'} layout "${layout.title}" (${layout.estimatedPlots} estimated plots)`,
    });

    return this.getLayoutById(layout.id, seller);
  },

  async updatePrivateLayout(seller, layoutId, input = {}) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    assertBrokerCanDirectlyEditLayout(seller, layout);

    const merged = {
      title: input.title !== undefined ? String(input.title).trim() : layout.title,
      developerName:
        input.developerName !== undefined
          ? String(input.developerName).trim()
          : layout.developerName || '',
      description:
        input.description !== undefined ? String(input.description).trim() : layout.description,
      city: input.city !== undefined ? String(input.city).trim() : layout.city,
      locality: input.locality !== undefined ? String(input.locality).trim() : layout.locality,
      exactAddress:
        input.exactAddress !== undefined
          ? String(input.exactAddress).trim()
          : layout.exactAddress || '',
      coordinates:
        input.coordinates !== undefined ? input.coordinates : layout.coordinates,
      totalAreaSqFt:
        input.totalAreaSqFt !== undefined
          ? input.totalAreaSqFt === '' || input.totalAreaSqFt === null
            ? null
            : Number(input.totalAreaSqFt)
          : layout.totalAreaSqFt,
      estimatedPlots:
        input.estimatedPlots !== undefined
          ? Number(input.estimatedPlots)
          : layout.estimatedPlots,
      amenities:
        input.amenities !== undefined
          ? Array.isArray(input.amenities)
            ? input.amenities.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 30)
            : layout.amenities
          : layout.amenities,
      asDraft: true,
    };

    const errors = validateLayoutRequest(merged);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    if (input.brochureId !== undefined) {
      if (!input.brochureId) {
        layout.brochure = null;
      } else {
        const bAsset = await filesService.findOwnedAssets(
          seller.id,
          [input.brochureId],
          FILE_CATEGORIES.BROCHURE,
        );
        layout.brochure = bAsset[0]._id;
      }
    }

    if (input.ownershipDocIds !== undefined) {
      if (!Array.isArray(input.ownershipDocIds)) {
        throw ApiError.badRequest('ownershipDocIds must be an array');
      }
      const docs = input.ownershipDocIds.length
        ? await filesService.findOwnedAssets(
            seller.id,
            input.ownershipDocIds,
            FILE_CATEGORIES.OWNERSHIP_DOC,
          )
        : [];
      layout.ownershipDocs = docs.map((d) => d._id);
    }

    if (input.photoIds !== undefined) {
      if (!Array.isArray(input.photoIds) || input.photoIds.length > 15) {
        throw ApiError.badRequest('photoIds must be an array of at most 15 items');
      }
      const pDocs = input.photoIds.length
        ? await filesService.findOwnedAssets(seller.id, input.photoIds, FILE_CATEGORIES.PHOTO)
        : [];
      layout.photos = pDocs.map((d) => d._id);
    }

    layout.title = merged.title;
    layout.developerName = merged.developerName;
    layout.description = merged.description;
    layout.city = merged.city;
    layout.locality = merged.locality;
    layout.exactAddress = merged.exactAddress;
    layout.coordinates = {
      lat: Number(merged.coordinates.lat),
      lng: Number(merged.coordinates.lng),
    };
    layout.totalAreaSqFt = merged.totalAreaSqFt;
    layout.estimatedPlots = merged.estimatedPlots;
    layout.amenities = merged.amenities;

    if (input.linkedPropertyId !== undefined) {
      layout.linkedProperty = await resolveValidLinkedProperty(seller.id, input.linkedPropertyId);
    }

    if (input.consentAccepted !== undefined) {
      layout.sellerConsent = {
        accepted: Boolean(input.consentAccepted),
        acceptedAt: input.consentAccepted
          ? layout.sellerConsent?.acceptedAt || new Date()
          : null,
        termsVersion: CONSENT_TERMS_VERSION,
        withdrawnAt: null,
      };
    }

    await layout.save();

    await auditService.record({
      actor: seller,
      action: 'layout.draft_updated',
      targetType: 'PlotLayout',
      targetId: layout.id,
      summary: `Updated private plot layout "${layout.title}"`,
    });

    return this.getLayoutById(layout.id, seller);
  },

  async deletePrivateLayout(seller, layoutId) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    if (!isLayoutSeller(seller, layout)) {
      throw ApiError.forbidden('You can only delete your own private plot layouts');
    }
    if (
      layout.status === LAYOUT_STATUS.LIVE ||
      layout.approvedAt ||
      (!layout.isPrivateDraft && layout.status !== LAYOUT_STATUS.DRAFT)
    ) {
      throw ApiError.conflict(
        'Only unapproved private draft layouts can be deleted. Submitted or live layouts are retained for verification history.',
      );
    }

    await Plot.deleteMany({ layout: layout._id });
    await PlotLayout.deleteOne({ _id: layout._id });

    await auditService.record({
      actor: seller,
      action: 'layout.draft_deleted',
      targetType: 'PlotLayout',
      targetId: layoutId,
      summary: `Deleted private draft plot layout "${layout.title}"`,
    });

    return { deleted: true, id: layoutId };
  },

  async sellerUpdateGeometry(seller, layoutId, input = {}) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    assertBrokerCanDirectlyEditLayout(seller, layout);

    if (input.coordinates !== undefined) {
      const lat = Number(input.coordinates?.lat);
      const lng = Number(input.coordinates?.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        throw ApiError.badRequest('Valid latitude and longitude are required');
      }
      layout.coordinates = { lat, lng };
    }

    if (input.projectBoundary !== undefined) {
      if (input.projectBoundary === null) {
        layout.projectBoundary = undefined;
      } else {
        const err = validateGeoJsonPolygon(input.projectBoundary);
        if (err) throw ApiError.badRequest(err);
        layout.projectBoundary = {
          type: 'Polygon',
          coordinates: [
            input.projectBoundary.coordinates[0].map(([lng, lat]) => [Number(lng), Number(lat)]),
          ],
        };
      }
    }

    if (input.commonAreas !== undefined) {
      layout.commonAreas = sanitizeCommonAreas(input.commonAreas);
    }

    await layout.save();
    await auditService.record({
      actor: seller,
      action: 'layout.seller_geometry_saved',
      targetType: 'PlotLayout',
      targetId: layout.id,
      summary: `Broker saved boundary & common areas on private draft "${layout.title}"`,
    });

    return this.getLayoutById(layout.id, seller);
  },

  async sellerAddPlot(seller, layoutId, input = {}) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    assertBrokerCanDirectlyEditLayout(seller, layout);

    const count = await Plot.countDocuments({ layout: layout._id });
    if (count >= MAX_PLOTS_PER_LAYOUT) {
      throw ApiError.badRequest(`Maximum ${MAX_PLOTS_PER_LAYOUT} plots allowed per layout`);
    }

    const errors = validatePlotInput(input);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const existing = await Plot.exists({
      layout: layout._id,
      plotNumber: String(input.plotNumber).trim(),
    });
    if (existing) {
      throw ApiError.conflict(`Plot number "${input.plotNumber}" already exists in this layout`);
    }

    const areaUnit = input.areaUnit || PLOT_AREA_UNITS.SQ_FT;
    const hasAreaVal =
      input.areaValue !== undefined && input.areaValue !== null && input.areaValue !== '';
    const sizeSqFt = hasAreaVal
      ? convertPlotAreaToSqFt(input.areaValue, areaUnit)
      : Number(input.sizeSqFt);
    const areaValue = hasAreaVal ? Number(input.areaValue) : sizeSqFt;

    const plot = await Plot.create({
      layout: layout._id,
      plotNumber: String(input.plotNumber).trim(),
      sizeSqFt,
      areaValue,
      areaUnit,
      dimensions: String(input.dimensions || '').trim(),
      facing: input.facing,
      price: Number(input.price),
      status: input.status || PLOT_STATUS.AVAILABLE,
      notes: String(input.notes || '').trim(),
      boundary: {
        type: 'Polygon',
        coordinates: [
          input.boundary.coordinates[0].map(([lng, lat]) => [Number(lng), Number(lat)]),
        ],
      },
    });

    await auditService.record({
      actor: seller,
      action: 'plot.seller_created',
      targetType: 'Plot',
      targetId: plot.id,
      summary: `Broker added plot ${plot.plotNumber} to "${layout.title}"`,
    });

    return this.getLayoutById(layout.id, seller);
  },

  async sellerUpdatePlot(seller, layoutId, plotId, input = {}) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    assertBrokerCanDirectlyEditLayout(seller, layout);

    const errors = validatePlotInput(input, { partial: true });
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const plot = await Plot.findOne({ _id: plotId, layout: layout._id });
    if (!plot) throw ApiError.notFound('Plot not found');

    if (input.plotNumber !== undefined) plot.plotNumber = String(input.plotNumber).trim();
    if (input.areaUnit !== undefined) plot.areaUnit = input.areaUnit;
    if (input.areaValue !== undefined && input.areaValue !== null && input.areaValue !== '') {
      plot.areaValue = Number(input.areaValue);
      plot.sizeSqFt = convertPlotAreaToSqFt(plot.areaValue, plot.areaUnit || PLOT_AREA_UNITS.SQ_FT);
    } else if (input.sizeSqFt !== undefined) {
      plot.sizeSqFt = Number(input.sizeSqFt);
      if (input.areaUnit === undefined || plot.areaUnit === PLOT_AREA_UNITS.SQ_FT) {
        plot.areaValue = Number(input.sizeSqFt);
      }
    }
    if (input.dimensions !== undefined) plot.dimensions = String(input.dimensions || '').trim();
    if (input.facing !== undefined) plot.facing = input.facing;
    if (input.price !== undefined) plot.price = Number(input.price);
    if (input.status !== undefined) plot.status = input.status;
    if (input.notes !== undefined) plot.notes = String(input.notes || '').trim();
    if (input.boundary !== undefined) {
      plot.boundary = {
        type: 'Polygon',
        coordinates: [
          input.boundary.coordinates[0].map(([lng, lat]) => [Number(lng), Number(lat)]),
        ],
      };
    }

    try {
      await plot.save();
    } catch (err) {
      if (err.code === 11000) {
        throw ApiError.conflict(`Plot number "${plot.plotNumber}" already exists in this layout`);
      }
      throw err;
    }

    await auditService.record({
      actor: seller,
      action: 'plot.seller_updated',
      targetType: 'Plot',
      targetId: plot.id,
      summary: `Broker updated plot ${plot.plotNumber} on "${layout.title}"`,
    });

    return this.getLayoutById(layout.id, seller);
  },

  async sellerDeletePlot(seller, layoutId, plotId) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    assertBrokerCanDirectlyEditLayout(seller, layout);

    const plot = await Plot.findOneAndDelete({ _id: plotId, layout: layout._id });
    if (!plot) throw ApiError.notFound('Plot not found');

    await auditService.record({
      actor: seller,
      action: 'plot.seller_deleted',
      targetType: 'Plot',
      targetId: plot.id,
      summary: `Broker deleted plot ${plot.plotNumber} from "${layout.title}"`,
    });

    return this.getLayoutById(layout.id, seller);
  },

  async manageClientPreview(seller, layoutId, input = {}) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    if (!isLayoutSeller(seller, layout)) {
      throw ApiError.forbidden('You can only share your own plot layouts');
    }

    const enabled = Boolean(input.enabled);
    layout.clientPreviewEnabled = enabled;
    if (enabled && (!layout.clientPreviewToken || input.regenerate)) {
      layout.clientPreviewToken = crypto.randomBytes(16).toString('hex');
    }
    if (!enabled && input.revoke) {
      layout.clientPreviewToken = null;
    }
    await layout.save();

    await auditService.record({
      actor: seller,
      action: enabled ? 'layout.client_preview_enabled' : 'layout.client_preview_disabled',
      targetType: 'PlotLayout',
      targetId: layout.id,
      summary: `${enabled ? 'Enabled' : 'Disabled'} restricted client preview link for "${layout.title}"`,
    });

    return this.getLayoutById(layout.id, seller);
  },

  async getByClientPreviewToken(token) {
    const clean = String(token || '').trim();
    if (clean.length < 16) throw ApiError.notFound('Client preview link is invalid or expired');

    const layout = await PlotLayout.findOne({
      clientPreviewToken: clean,
      clientPreviewEnabled: true,
    })
      .populate('seller', SELLER_POPULATE)
      .populate('photos', FILE_POPULATE);

    if (!layout || layout.seller?.isBlocked || layout.seller?.isActive === false) {
      throw ApiError.notFound('Client preview link is invalid or expired');
    }

    await this.expireStalePlotHolds(layout.id);
    const plots = await Plot.find({ layout: layout._id }).sort({ plotNumber: 1 });
    return serializeLayout(layout, plots, {
      viewer: null,
      unlocked: false,
      clientPreview: true,
    });
  },

  async submitDraftLayout(seller, layoutId, input = {}) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    if (!isLayoutSeller(seller, layout)) {
      throw ApiError.forbidden('You can only submit your own mapping request');
    }
    if (layout.status === LAYOUT_STATUS.LIVE) {
      throw ApiError.conflict(
        'Layout is already verified and live. Use the revision workflow to submit updates for re-verification.',
      );
    }

    if (input.title !== undefined) layout.title = String(input.title).trim();
    if (input.developerName !== undefined) layout.developerName = String(input.developerName).trim();
    if (input.description !== undefined) layout.description = String(input.description).trim();
    if (input.city !== undefined) layout.city = String(input.city).trim();
    if (input.locality !== undefined) layout.locality = String(input.locality).trim();
    if (input.exactAddress !== undefined) layout.exactAddress = String(input.exactAddress).trim();
    if (input.totalAreaSqFt !== undefined && input.totalAreaSqFt !== '') {
      layout.totalAreaSqFt = Number(input.totalAreaSqFt);
    }
    if (input.estimatedPlots !== undefined) {
      layout.estimatedPlots = Number(input.estimatedPlots);
    }
    if (Array.isArray(input.amenities)) {
      layout.amenities = input.amenities
        .map((x) => String(x || '').trim())
        .filter(Boolean)
        .slice(0, 30);
    }
    if (input.brochureId) {
      const bAsset = await filesService.findOwnedAssets(
        seller.id,
        [input.brochureId],
        FILE_CATEGORIES.BROCHURE,
      );
      layout.brochure = bAsset[0]._id;
    }
    if (Array.isArray(input.ownershipDocIds) && input.ownershipDocIds.length) {
      const docs = await filesService.findOwnedAssets(
        seller.id,
        input.ownershipDocIds,
        FILE_CATEGORIES.OWNERSHIP_DOC,
      );
      layout.ownershipDocs = docs.map((d) => d._id);
    }
    if (Array.isArray(input.photoIds) && input.photoIds.length) {
      const pDocs = await filesService.findOwnedAssets(
        seller.id,
        input.photoIds,
        FILE_CATEGORIES.PHOTO,
      );
      layout.photos = pDocs.map((d) => d._id);
    }
    if (input.consentAccepted === true) {
      layout.sellerConsent = {
        accepted: true,
        acceptedAt: layout.sellerConsent?.acceptedAt || new Date(),
        termsVersion: CONSENT_TERMS_VERSION,
        withdrawnAt: null,
      };
    }

    const plotCount = await Plot.countDocuments({ layout: layout._id });
    const fullCheck = validateLayoutRequest({
      title: layout.title,
      developerName: layout.developerName,
      description: layout.description,
      city: layout.city,
      locality: layout.locality,
      exactAddress: layout.exactAddress,
      coordinates: layout.coordinates,
      totalAreaSqFt: layout.totalAreaSqFt,
      estimatedPlots: Math.max(plotCount, layout.estimatedPlots || 1),
      projectBoundary: layout.projectBoundary?.coordinates?.length ? layout.projectBoundary : undefined,
      amenities: layout.amenities,
      consentAccepted: Boolean(layout.sellerConsent?.accepted),
      asDraft: false,
    });
    if (!layout.ownershipDocs || layout.ownershipDocs.length === 0) {
      fullCheck.ownershipDocIds =
        'At least one ownership or development authorisation document is required for UniiHub verification';
    }
    if (Object.keys(fullCheck).length > 0) {
      throw ApiError.badRequest('Complete required verification details before submitting', fullCheck);
    }

    if (!layout.entitlementReserved) {
      await plansService.reserveOncePerAccountLayout(
        seller.id,
        Math.max(plotCount, layout.estimatedPlots || 1),
      );
      layout.entitlementReserved = true;
    }

    const duplicateMatches = await findDuplicateLocationMatches({
      excludeLayoutId: layout._id,
      city: layout.city,
      locality: layout.locality,
      title: layout.title,
      coordinates: layout.coordinates,
    });

    layout.isPrivateDraft = false;
    layout.duplicateFlagged = duplicateMatches.length > 0;
    layout.duplicateMatches = duplicateMatches;
    layout.mappingStatus = MAPPING_WORKFLOW_STATUS.SUBMITTED;
    layout.status = LAYOUT_STATUS.PENDING;
    layout.rejectionReason = '';
    appendDecision(layout, {
      actor: seller,
      action: 'submitted_for_verification',
      status: MAPPING_WORKFLOW_STATUS.SUBMITTED,
      reason: String(input.note || '').trim(),
    });
    await layout.save();

    await notificationService.create({
      userId: seller.id,
      type: 'verification_update',
      title: `Submitted for UniiHub Verification: ${layout.title}`,
      body: 'Your plot layout and documents are now in the Admin Control Center for verification.',
      link: '/dashboard',
    });

    await auditService.record({
      actor: seller,
      action: 'layout.submitted_for_verification',
      targetType: 'PlotLayout',
      targetId: layout.id,
      summary: `Submitted layout "${layout.title}" (${plotCount} drawn plots) for UniiHub verification`,
    });

    return this.getLayoutById(layout.id, seller);
  },

  async saveRevision(seller, layoutId, input = {}) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    if (!isLayoutSeller(seller, layout)) {
      throw ApiError.forbidden('You can only submit revisions for your own approved plot layouts');
    }
    if (layout.status !== LAYOUT_STATUS.LIVE && !layout.approvedAt) {
      throw ApiError.badRequest(
        'Revisions apply only to approved layouts. Unapproved private drafts can be edited directly.',
      );
    }

    let nextBoundary =
      input.projectBoundary !== undefined
        ? input.projectBoundary
        : (layout.pendingRevision?.projectBoundary ?? layout.projectBoundary ?? null);

    if (nextBoundary) {
      const bErr = validateGeoJsonPolygon(nextBoundary);
      if (bErr) throw ApiError.badRequest(bErr);
      nextBoundary = {
        type: 'Polygon',
        coordinates: [
          nextBoundary.coordinates[0].map(([lng, lat]) => [Number(lng), Number(lat)]),
        ],
      };
    }

    const nextCommonAreas =
      input.commonAreas !== undefined
        ? sanitizeCommonAreas(input.commonAreas)
        : (layout.pendingRevision?.commonAreas ?? layout.commonAreas ?? []);

    let nextPlots = layout.pendingRevision?.plots;
    if (input.plots !== undefined) {
      if (!Array.isArray(input.plots) || input.plots.length > MAX_PLOTS_PER_LAYOUT) {
        throw ApiError.badRequest(
          `Revision plots must be an array of at most ${MAX_PLOTS_PER_LAYOUT} plots`,
        );
      }
      const seenNums = new Set();
      nextPlots = input.plots.map((p) => {
        const pErrs = validatePlotInput(p);
        if (Object.keys(pErrs).length > 0) {
          throw ApiError.badRequest(
            `Invalid plot "${p.plotNumber || ''}": ${Object.values(pErrs)[0]}`,
            pErrs,
          );
        }
        const cleanNum = String(p.plotNumber).trim();
        const key = cleanNum.toLowerCase();
        if (seenNums.has(key)) {
          throw ApiError.conflict(`Duplicate plot number "${cleanNum}" in revision`);
        }
        seenNums.add(key);
        const areaUnit = p.areaUnit || PLOT_AREA_UNITS.SQ_FT;
        const hasAreaVal = p.areaValue !== undefined && p.areaValue !== null && p.areaValue !== '';
        const sizeSqFt = hasAreaVal
          ? convertPlotAreaToSqFt(p.areaValue, areaUnit)
          : Number(p.sizeSqFt);
        return {
          plotNumber: cleanNum,
          sizeSqFt,
          areaValue: hasAreaVal ? Number(p.areaValue) : sizeSqFt,
          areaUnit,
          dimensions: String(p.dimensions || '').trim(),
          facing: p.facing,
          price: Number(p.price),
          status: p.status || PLOT_STATUS.AVAILABLE,
          notes: String(p.notes || '').trim(),
          boundary: {
            type: 'Polygon',
            coordinates: [
              p.boundary.coordinates[0].map(([lng, lat]) => [Number(lng), Number(lat)]),
            ],
          },
        };
      });
    } else if (!Array.isArray(nextPlots)) {
      const currentPlots = await Plot.find({ layout: layout._id }).sort({ plotNumber: 1 });
      nextPlots = currentPlots.map((p) => ({
        plotNumber: p.plotNumber,
        sizeSqFt: p.sizeSqFt,
        areaValue: p.areaValue ?? p.sizeSqFt,
        areaUnit: p.areaUnit || PLOT_AREA_UNITS.SQ_FT,
        dimensions: p.dimensions || '',
        facing: p.facing,
        price: p.price,
        status: p.status,
        notes: p.notes || '',
        boundary: p.boundary,
      }));
    }

    const submitNow = Boolean(input.submit);
    const note = String(input.note ?? layout.pendingRevision?.note ?? '').trim();
    if (submitNow && note.length < 5) {
      throw ApiError.badRequest(
        'Provide a brief summary of what changed in this revision (minimum 5 characters)',
      );
    }

    layout.pendingRevision = {
      status: submitNow ? 'submitted' : 'draft',
      note,
      reviewNote: '',
      title: String(input.title ?? layout.pendingRevision?.title ?? layout.title).trim(),
      description: String(
        input.description ?? layout.pendingRevision?.description ?? layout.description,
      ).trim(),
      totalAreaSqFt:
        input.totalAreaSqFt !== undefined
          ? Number(input.totalAreaSqFt) || null
          : (layout.pendingRevision?.totalAreaSqFt ?? layout.totalAreaSqFt),
      amenities: Array.isArray(input.amenities)
        ? input.amenities.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 30)
        : (layout.pendingRevision?.amenities ?? layout.amenities ?? []),
      projectBoundary: nextBoundary,
      commonAreas: nextCommonAreas,
      plots: nextPlots,
      submittedAt: submitNow ? new Date() : layout.pendingRevision?.submittedAt || null,
      reviewedAt: null,
      reviewedBy: null,
    };

    if (submitNow) {
      appendDecision(layout, {
        actor: seller,
        action: 'revision_submitted',
        status: 'revision_submitted',
        reason: note,
      });
    }

    await layout.save();

    await auditService.record({
      actor: seller,
      action: submitNow ? 'layout.revision_submitted' : 'layout.revision_saved',
      targetType: 'PlotLayout',
      targetId: layout.id,
      summary: `${submitNow ? 'Submitted' : 'Saved'} revision on approved layout "${layout.title}"`,
    });

    return this.getLayoutById(layout.id, seller);
  },

  async adminDecideRevision(admin, layoutId, input = {}) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    if (!layout.pendingRevision || layout.pendingRevision.status !== 'submitted') {
      throw ApiError.badRequest('No submitted revision is awaiting Admin verification');
    }

    const { decision, reason = '' } = input;
    if (!['approve', 'reject', 'changes_requested'].includes(decision)) {
      throw ApiError.badRequest('decision must be approve, reject, or changes_requested');
    }
    const cleanReason = String(reason || '').trim();
    if (decision !== 'approve' && cleanReason.length < 5) {
      throw ApiError.badRequest('Provide a clear reason (minimum 5 characters)');
    }

    if (decision === 'approve') {
      const rev = layout.pendingRevision;
      if (rev.title) layout.title = rev.title;
      if (rev.description) layout.description = rev.description;
      if (rev.totalAreaSqFt != null) layout.totalAreaSqFt = rev.totalAreaSqFt;
      if (Array.isArray(rev.amenities)) layout.amenities = rev.amenities;
      if (rev.projectBoundary?.coordinates?.length) {
        const bErr = validateGeoJsonPolygon(rev.projectBoundary);
        if (bErr) throw ApiError.badRequest(bErr);
        layout.projectBoundary = rev.projectBoundary;
      }
      if (Array.isArray(rev.commonAreas)) {
        layout.commonAreas = sanitizeCommonAreas(rev.commonAreas);
      }

      if (Array.isArray(rev.plots) && rev.plots.length > 0) {
        if (rev.plots.length > MAX_PLOTS_PER_LAYOUT) {
          throw ApiError.badRequest(`Maximum ${MAX_PLOTS_PER_LAYOUT} plots allowed`);
        }
        const existingPlots = await Plot.find({ layout: layout._id });
        const byNum = new Map(existingPlots.map((p) => [p.plotNumber, p]));
        const incomingNums = new Set();

        for (const rp of rev.plots) {
          const pErrs = validatePlotInput(rp);
          if (Object.keys(pErrs).length > 0) {
            throw ApiError.badRequest(`Invalid plot in revision: ${rp.plotNumber}`, pErrs);
          }
          incomingNums.add(rp.plotNumber);
          const match = byNum.get(rp.plotNumber);
          if (match) {
            match.sizeSqFt = rp.sizeSqFt;
            match.areaValue = rp.areaValue ?? rp.sizeSqFt;
            match.areaUnit = rp.areaUnit || PLOT_AREA_UNITS.SQ_FT;
            match.dimensions = rp.dimensions || '';
            match.facing = rp.facing;
            match.price = rp.price;
            if (match.status !== PLOT_STATUS.ON_HOLD) {
              match.status = rp.status || match.status;
            }
            match.notes = rp.notes || '';
            match.boundary = rp.boundary;
            await match.save();
          } else {
            await Plot.create({
              layout: layout._id,
              plotNumber: rp.plotNumber,
              sizeSqFt: rp.sizeSqFt,
              areaValue: rp.areaValue ?? rp.sizeSqFt,
              areaUnit: rp.areaUnit || PLOT_AREA_UNITS.SQ_FT,
              dimensions: rp.dimensions || '',
              facing: rp.facing,
              price: rp.price,
              status: rp.status || PLOT_STATUS.AVAILABLE,
              notes: rp.notes || '',
              boundary: rp.boundary,
            });
          }
        }

        for (const oldPlot of existingPlots) {
          if (!incomingNums.has(oldPlot.plotNumber) && oldPlot.status !== PLOT_STATUS.ON_HOLD) {
            await Plot.deleteOne({ _id: oldPlot._id });
          }
        }
      }

      layout.pendingRevision = null;
      layout.approvedBy = admin.id;
      layout.approvedAt = new Date();
      appendDecision(layout, {
        actor: admin,
        action: 'revision_approved',
        status: LAYOUT_STATUS.LIVE,
        reason: cleanReason || 'Approved layout revision',
      });
      await layout.save();

      await notificationService.create({
        userId: layout.seller,
        type: 'verification_update',
        title: `Layout Revision Approved: ${layout.title}`,
        body: cleanReason || 'Your revised plot boundaries and details are now live.',
        link: '/dashboard',
      });
    } else {
      layout.pendingRevision.status = decision === 'reject' ? 'rejected' : 'changes_requested';
      layout.pendingRevision.reviewNote = cleanReason;
      layout.pendingRevision.reviewedAt = new Date();
      layout.pendingRevision.reviewedBy = admin.id;
      appendDecision(layout, {
        actor: admin,
        action: `revision_${decision}`,
        status: layout.pendingRevision.status,
        reason: cleanReason,
      });
      await layout.save();

      await notificationService.create({
        userId: layout.seller,
        type: 'verification_update',
        title:
          decision === 'reject'
            ? `Layout Revision Rejected: ${layout.title}`
            : `Layout Revision Corrections Requested: ${layout.title}`,
        body: cleanReason,
        link: '/dashboard',
      });
    }

    await auditService.record({
      actor: admin,
      action: `layout.revision_${decision}`,
      targetType: 'PlotLayout',
      targetId: layout.id,
      summary: `Admin ${decision} revision on "${layout.title}"${cleanReason ? ` (${cleanReason})` : ''}`,
    });

    return this.getLayoutById(layout.id, admin);
  },

  async listPublic(query = {}) {
    await this.expireStalePlotHolds();
    const filter = {
      status: LAYOUT_STATUS.LIVE,
      isPrivateDraft: { $ne: true },
      isHiddenByConsent: false,
    };
    if (query.city) filter.city = new RegExp(String(query.city).trim(), 'i');
    if (query.locality) filter.locality = new RegExp(String(query.locality).trim(), 'i');

    const [docs, promoFlags] = await Promise.all([
      PlotLayout.find(filter)
        .sort({ createdAt: -1 })
        .limit(50)
        .populate('seller', SELLER_POPULATE)
        .populate('photos', FILE_POPULATE)
        .populate('brochure', FILE_POPULATE),
      adminService.getActivePromotionFlags(),
    ]);

    const visibleDocs = docs
      .filter((d) => !d.seller?.isBlocked)
      .sort(
        (a, b) =>
          Number(promoFlags.featuredProjectIds.has(b.id)) -
          Number(promoFlags.featuredProjectIds.has(a.id)),
      );
    const layoutIds = visibleDocs.map((d) => d._id);
    const allPlots = await Plot.find({ layout: { $in: layoutIds } }).sort({ plotNumber: 1 });
    const plotsByLayout = new Map();
    for (const p of allPlots) {
      const k = String(p.layout);
      if (!plotsByLayout.has(k)) plotsByLayout.set(k, []);
      plotsByLayout.get(k).push(p);
    }

    return visibleDocs.map((d) =>
      serializeLayout(d, plotsByLayout.get(d.id) || [], {
        viewer: null,
        unlocked: false,
        isFeatured: promoFlags.featuredProjectIds.has(d.id),
      }),
    );
  },

  async listMine(seller) {
    await this.expireStalePlotHolds();
    const docs = await PlotLayout.find({ seller: seller.id })
      .sort({ createdAt: -1 })
      .populate('seller', SELLER_POPULATE)
      .populate('photos', FILE_POPULATE)
      .populate('brochure', FILE_POPULATE)
      .populate('ownershipDocs', FILE_POPULATE);

    const layoutIds = docs.map((d) => d._id);
    const allPlots = await Plot.find({ layout: { $in: layoutIds } }).sort({ plotNumber: 1 });
    const plotsByLayout = new Map();
    for (const p of allPlots) {
      const k = String(p.layout);
      if (!plotsByLayout.has(k)) plotsByLayout.set(k, []);
      plotsByLayout.get(k).push(p);
    }

    return docs.map((d) =>
      serializeLayout(d, plotsByLayout.get(d.id) || [], { viewer: seller, unlocked: false }),
    );
  },

  async adminListQueue(status = LAYOUT_STATUS.PENDING) {
    await this.expireStalePlotHolds();
    let filter;
    if (status === 'revisions') {
      filter = { 'pendingRevision.status': 'submitted' };
    } else if (status && status !== 'all') {
      filter = { status, isPrivateDraft: { $ne: true } };
    } else {
      filter = {
        status: { $ne: LAYOUT_STATUS.DRAFT },
        isPrivateDraft: { $ne: true },
        mappingStatus: { $ne: MAPPING_WORKFLOW_STATUS.DRAFT },
      };
    }

    const docs = await PlotLayout.find(filter)
      .sort({ updatedAt: -1, createdAt: -1 })
      .limit(100)
      .populate('seller', SELLER_POPULATE)
      .populate('photos', FILE_POPULATE)
      .populate('brochure', FILE_POPULATE)
      .populate('ownershipDocs', FILE_POPULATE);

    const layoutIds = docs.map((d) => d._id);
    const allPlots = await Plot.find({ layout: { $in: layoutIds } }).sort({ plotNumber: 1 });
    const plotsByLayout = new Map();
    for (const p of allPlots) {
      const k = String(p.layout);
      if (!plotsByLayout.has(k)) plotsByLayout.set(k, []);
      plotsByLayout.get(k).push(p);
    }

    return docs.map((d) =>
      serializeLayout(d, plotsByLayout.get(d.id) || [], {
        viewer: { roles: [ROLES.ADMIN] },
        unlocked: false,
      }),
    );
  },

  async getLayoutById(layoutId, viewer = null, plotFilters = {}) {
    await this.expireStalePlotHolds(layoutId);
    const layout = await PlotLayout.findById(layoutId)
      .populate('seller', SELLER_POPULATE)
      .populate('photos', FILE_POPULATE)
      .populate('brochure', FILE_POPULATE)
      .populate('ownershipDocs', FILE_POPULATE);

    if (!layout) throw ApiError.notFound('Plot layout not found');

    const adminView = isAdmin(viewer);
    const sellerView = isLayoutSeller(viewer, layout);
    if (!adminView && !sellerView) {
      if (layout.status === LAYOUT_STATUS.DRAFT || layout.isPrivateDraft) {
        if (viewer) {
          throw ApiError.forbidden('You do not have access to another provider private plot layout');
        }
        throw ApiError.notFound('Plot layout is not publicly available');
      }
      if (layout.status !== LAYOUT_STATUS.LIVE || layout.isHiddenByConsent || layout.seller?.isBlocked) {
        throw ApiError.notFound('Plot layout is not publicly available');
      }
    }

    const plotQuery = { layout: layout._id };
    if (plotFilters.status) plotQuery.status = plotFilters.status;
    if (plotFilters.facing) plotQuery.facing = plotFilters.facing;
    if (plotFilters.minPrice != null && plotFilters.minPrice !== '') {
      plotQuery.price = { ...(plotQuery.price || {}), $gte: Number(plotFilters.minPrice) };
    }
    if (plotFilters.maxPrice != null && plotFilters.maxPrice !== '') {
      plotQuery.price = { ...(plotQuery.price || {}), $lte: Number(plotFilters.maxPrice) };
    }
    if (plotFilters.minSize != null && plotFilters.minSize !== '') {
      plotQuery.sizeSqFt = { ...(plotQuery.sizeSqFt || {}), $gte: Number(plotFilters.minSize) };
    }

    const [plots, promoFlags] = await Promise.all([
      Plot.find(plotQuery).sort({ plotNumber: 1 }),
      adminService.getActivePromotionFlags(),
    ]);

    let unlocked = false;
    if (viewer && !adminView && !sellerView) {
      unlocked = await paymentsService.hasActiveUnlock({
        userId: viewer.id,
        targetType: UNLOCK_TARGET_TYPES.LAYOUT,
        targetId: layout.id,
      });
    }

    return serializeLayout(layout, plots, {
      viewer,
      unlocked,
      isFeatured: promoFlags.featuredProjectIds.has(layout.id),
    });
  },

  async getByShareSlug(slug, viewer = null, plotFilters = {}) {
    const layout = await PlotLayout.findOne({ shareSlug: String(slug || '').trim() });
    if (!layout) throw ApiError.notFound('Shared layout link not found');
    return this.getLayoutById(layout.id, viewer, plotFilters);
  },

  async adminDecideLayout(admin, layoutId, input = {}) {
    const errors = validateAdminLayoutDecision(input);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    if (layout.isPrivateDraft || layout.status === LAYOUT_STATUS.DRAFT) {
      throw ApiError.badRequest('Cannot publish a private draft that has not been submitted for verification');
    }

    layout.status = input.status;
    layout.rejectionReason =
      input.status === LAYOUT_STATUS.REJECTED ? String(input.reason || '').trim() : '';

    if (input.status === LAYOUT_STATUS.LIVE) {
      layout.isPrivateDraft = false;
      layout.approvedBy = admin.id;
      layout.approvedAt = new Date();
      layout.publishedAt = new Date();
      layout.mappingStatus = MAPPING_WORKFLOW_STATUS.PUBLISHED;
      const assetsToApprove = [...(layout.photos || []), ...(layout.brochure ? [layout.brochure] : [])];
      if (assetsToApprove.length) {
        await filesService.setModerationStatus(
          assetsToApprove,
          admin,
          MODERATION_STATUS.APPROVED,
          'Approved with layout',
        );
      }
    } else if (input.status === LAYOUT_STATUS.REJECTED) {
      layout.mappingStatus = MAPPING_WORKFLOW_STATUS.REJECTED;
      layout.adminReviewNote = layout.rejectionReason;
    }

    appendDecision(layout, {
      actor: admin,
      action: `admin_status_${input.status}`,
      status: input.status,
      reason: String(input.reason || '').trim(),
    });
    await layout.save();

    await notificationService.create({
      userId: layout.seller,
      type: 'verification_update',
      title: `Plot layout "${layout.title}" marked ${input.status}`,
      body:
        input.status === LAYOUT_STATUS.LIVE
          ? 'Your project and interactive plot map are now verified and publicly published.'
          : layout.rejectionReason || `Status updated to ${input.status}.`,
      link: '/dashboard',
    });

    await auditService.record({
      actor: admin,
      action: `layout.admin_${input.status}`,
      targetType: 'PlotLayout',
      targetId: layout.id,
      summary: `Admin marked layout "${layout.title}" as ${input.status}`,
    });

    return this.getLayoutById(layout.id, admin);
  },

  async adminUpdateMappingGeometry(admin, layoutId, input = {}) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');

    if (input.projectBoundary !== undefined) {
      if (input.projectBoundary === null) {
        layout.projectBoundary = undefined;
      } else {
        const err = validateGeoJsonPolygon(input.projectBoundary);
        if (err) throw ApiError.badRequest(err);
        layout.projectBoundary = {
          type: 'Polygon',
          coordinates: [
            input.projectBoundary.coordinates[0].map(([lng, lat]) => [Number(lng), Number(lat)]),
          ],
        };
      }
    }

    if (input.commonAreas !== undefined) {
      layout.commonAreas = sanitizeCommonAreas(input.commonAreas);
    }

    await layout.save();
    await auditService.record({
      actor: admin,
      action: 'layout.geometry_saved',
      targetType: 'PlotLayout',
      targetId: layout.id,
      summary: `Saved project boundary & common areas for "${layout.title}"`,
    });

    return this.getLayoutById(layout.id, admin);
  },

  async adminUpdateMappingWorkflow(admin, layoutId, input = {}) {
    const nextStatus = input.mappingStatus;
    if (!ALL_MAPPING_WORKFLOW_STATUSES.includes(nextStatus)) {
      throw ApiError.badRequest(`Invalid mappingStatus: ${nextStatus}`);
    }

    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    if (layout.isPrivateDraft || layout.status === LAYOUT_STATUS.DRAFT) {
      throw ApiError.badRequest('Private drafts cannot be moderated before provider submission');
    }

    const note = String(input.note || '').trim();
    if (note) layout.adminReviewNote = note;

    if (nextStatus === MAPPING_WORKFLOW_STATUS.REJECTED) {
      if (note.length < 5) {
        throw ApiError.badRequest('Provide a clear rejection reason (minimum 5 characters)');
      }
      layout.status = LAYOUT_STATUS.REJECTED;
      layout.rejectionReason = note;
    } else if (nextStatus === MAPPING_WORKFLOW_STATUS.DOCUMENTS_REQUIRED) {
      if (note.length < 5) {
        throw ApiError.badRequest(
          'Specify which corrections or documents are required (minimum 5 characters)',
        );
      }
      layout.status = LAYOUT_STATUS.PENDING;
    } else if (nextStatus === MAPPING_WORKFLOW_STATUS.MAPPING_IN_PROGRESS) {
      layout.mappingStartedAt = layout.mappingStartedAt || new Date();
    } else if (
      nextStatus === MAPPING_WORKFLOW_STATUS.MAPPING_COMPLETED ||
      nextStatus === MAPPING_WORKFLOW_STATUS.PENDING_PROVIDER_REVIEW
    ) {
      const plotCount = await Plot.countDocuments({ layout: layout._id });
      if (plotCount < 1) {
        throw ApiError.badRequest('Map at least 1 individual plot before completing mapping');
      }
      layout.mappingCompletedAt = new Date();
    } else if (nextStatus === MAPPING_WORKFLOW_STATUS.PUBLISHED) {
      const plotCount = await Plot.countDocuments({ layout: layout._id });
      if (plotCount < 1) {
        throw ApiError.badRequest('Map at least 1 individual plot before publishing');
      }
      layout.isPrivateDraft = false;
      layout.status = LAYOUT_STATUS.LIVE;
      layout.approvedBy = admin.id;
      layout.approvedAt = new Date();
      layout.publishedAt = new Date();
      const assetsToApprove = [...(layout.photos || []), ...(layout.brochure ? [layout.brochure] : [])];
      if (assetsToApprove.length) {
        await filesService.setModerationStatus(
          assetsToApprove,
          admin,
          MODERATION_STATUS.APPROVED,
          'Approved with published layout',
        );
      }
    }

    layout.mappingStatus = nextStatus;
    appendDecision(layout, {
      actor: admin,
      action: `workflow_${nextStatus}`,
      status: nextStatus,
      reason: note,
    });
    await layout.save();

    const NOTIF_BODY = {
      [MAPPING_WORKFLOW_STATUS.UNDER_REVIEW]: 'Your plot mapping request is now under admin review.',
      [MAPPING_WORKFLOW_STATUS.DOCUMENTS_REQUIRED]:
        note || 'Additional ownership or site plan documents are required for your mapping request.',
      [MAPPING_WORKFLOW_STATUS.MAPPING_IN_PROGRESS]:
        'Your project is now being mapped by the UniiHub team.',
      [MAPPING_WORKFLOW_STATUS.MAPPING_COMPLETED]:
        'Your interactive plot map is ready for review. Your completed plot map is available in your dashboard.',
      [MAPPING_WORKFLOW_STATUS.PENDING_PROVIDER_REVIEW]:
        'Your interactive plot map is ready for review. Your completed plot map is available in your dashboard.',
      [MAPPING_WORKFLOW_STATUS.PUBLISHED]:
        'Your project and interactive plot map are now published.',
      [MAPPING_WORKFLOW_STATUS.REJECTED]: note,
    };

    if (NOTIF_BODY[nextStatus]) {
      await notificationService.create({
        userId: layout.seller,
        type: 'verification_update',
        title: `Plot Mapping Update: ${layout.title}`,
        body: NOTIF_BODY[nextStatus],
        link: '/dashboard',
      });
    }

    await auditService.record({
      actor: admin,
      action: `layout.workflow_${nextStatus}`,
      targetType: 'PlotLayout',
      targetId: layout.id,
      summary: `Admin set mapping status for "${layout.title}" to ${nextStatus}`,
    });

    return this.getLayoutById(layout.id, admin);
  },

  async providerReviewMapping(seller, layoutId, input = {}) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    if (!isLayoutSeller(seller, layout)) {
      throw ApiError.forbidden('You can only review your own project mapping');
    }

    const { action, note = '' } = input;
    if (!['approve_for_publish', 'request_correction'].includes(action)) {
      throw ApiError.badRequest('action must be approve_for_publish or request_correction');
    }

    if (action === 'request_correction') {
      const cleanNote = String(note || '').trim();
      if (cleanNote.length < 5) {
        throw ApiError.badRequest('Describe the requested plot map corrections (min 5 characters)');
      }
      layout.mappingStatus = MAPPING_WORKFLOW_STATUS.MAPPING_IN_PROGRESS;
      layout.providerReviewNote = cleanNote;
      appendDecision(layout, {
        actor: seller,
        action: 'provider_request_correction',
        status: MAPPING_WORKFLOW_STATUS.MAPPING_IN_PROGRESS,
        reason: cleanNote,
      });
      await layout.save();

      await notificationService.create({
        userId: seller.id,
        type: 'verification_update',
        title: `Correction Requested: ${layout.title}`,
        body: 'Your plot mapping correction request has been submitted.',
        link: '/dashboard',
      });
    } else {
      layout.mappingStatus = MAPPING_WORKFLOW_STATUS.APPROVED;
      layout.providerConfirmedAt = new Date();
      if (note) layout.providerReviewNote = String(note).trim();
      appendDecision(layout, {
        actor: seller,
        action: 'provider_approve_for_publish',
        status: MAPPING_WORKFLOW_STATUS.APPROVED,
        reason: String(note || '').trim(),
      });
      await layout.save();
    }

    await auditService.record({
      actor: seller,
      action: `layout.provider_${action}`,
      targetType: 'PlotLayout',
      targetId: layout.id,
      summary: `Provider ${action} on "${layout.title}"`,
    });

    return this.getLayoutById(layout.id, seller);
  },

  async adminAddPlot(admin, layoutId, input = {}) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');

    const count = await Plot.countDocuments({ layout: layout._id });
    if (count >= MAX_PLOTS_PER_LAYOUT) {
      throw ApiError.badRequest(`Maximum ${MAX_PLOTS_PER_LAYOUT} plots allowed per layout`);
    }

    const errors = validatePlotInput(input);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const existing = await Plot.exists({
      layout: layout._id,
      plotNumber: String(input.plotNumber).trim(),
    });
    if (existing) {
      throw ApiError.conflict(`Plot number "${input.plotNumber}" already exists in this layout`);
    }

    const areaUnit = input.areaUnit || PLOT_AREA_UNITS.SQ_FT;
    const hasAreaVal =
      input.areaValue !== undefined && input.areaValue !== null && input.areaValue !== '';
    const sizeSqFt = hasAreaVal
      ? convertPlotAreaToSqFt(input.areaValue, areaUnit)
      : Number(input.sizeSqFt);
    const areaValue = hasAreaVal ? Number(input.areaValue) : sizeSqFt;

    const plot = await Plot.create({
      layout: layout._id,
      plotNumber: String(input.plotNumber).trim(),
      sizeSqFt,
      areaValue,
      areaUnit,
      dimensions: String(input.dimensions || '').trim(),
      facing: input.facing,
      price: Number(input.price),
      status: input.status || PLOT_STATUS.AVAILABLE,
      notes: String(input.notes || '').trim(),
      boundary: {
        type: 'Polygon',
        coordinates: [
          input.boundary.coordinates[0].map(([lng, lat]) => [Number(lng), Number(lat)]),
        ],
      },
    });

    await auditService.record({
      actor: admin,
      action: 'plot.created',
      targetType: 'Plot',
      targetId: plot.id,
      summary: `Added plot ${plot.plotNumber} to layout ${layout.title}`,
    });

    return this.getLayoutById(layout.id, admin);
  },

  async adminUpdatePlot(admin, layoutId, plotId, input = {}) {
    const errors = validatePlotInput(input, { partial: true });
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const plot = await Plot.findOne({ _id: plotId, layout: layoutId });
    if (!plot) throw ApiError.notFound('Plot not found');

    if (input.plotNumber !== undefined) plot.plotNumber = String(input.plotNumber).trim();
    if (input.areaUnit !== undefined) plot.areaUnit = input.areaUnit;
    if (input.areaValue !== undefined && input.areaValue !== null && input.areaValue !== '') {
      plot.areaValue = Number(input.areaValue);
      plot.sizeSqFt = convertPlotAreaToSqFt(plot.areaValue, plot.areaUnit || PLOT_AREA_UNITS.SQ_FT);
    } else if (input.sizeSqFt !== undefined) {
      plot.sizeSqFt = Number(input.sizeSqFt);
      if (input.areaUnit === undefined || plot.areaUnit === PLOT_AREA_UNITS.SQ_FT) {
        plot.areaValue = Number(input.sizeSqFt);
      }
    }
    if (input.dimensions !== undefined) plot.dimensions = String(input.dimensions || '').trim();
    if (input.facing !== undefined) plot.facing = input.facing;
    if (input.price !== undefined) plot.price = Number(input.price);
    if (input.status !== undefined) plot.status = input.status;
    if (input.notes !== undefined) plot.notes = String(input.notes).trim();
    if (input.boundary !== undefined) {
      plot.boundary = {
        type: 'Polygon',
        coordinates: [
          input.boundary.coordinates[0].map(([lng, lat]) => [Number(lng), Number(lat)]),
        ],
      };
    }

    try {
      await plot.save();
    } catch (err) {
      if (err.code === 11000) {
        throw ApiError.conflict(`Plot number "${plot.plotNumber}" already exists in this layout`);
      }
      throw err;
    }

    await auditService.record({
      actor: admin,
      action: 'plot.updated',
      targetType: 'Plot',
      targetId: plot.id,
      summary: `Updated plot ${plot.plotNumber}`,
    });

    return this.getLayoutById(layoutId, admin);
  },

  async adminDeletePlot(admin, layoutId, plotId) {
    const plot = await Plot.findOneAndDelete({ _id: plotId, layout: layoutId });
    if (!plot) throw ApiError.notFound('Plot not found');

    await auditService.record({
      actor: admin,
      action: 'plot.deleted',
      targetType: 'Plot',
      targetId: plot.id,
      summary: `Deleted plot ${plot.plotNumber}`,
    });

    return this.getLayoutById(layoutId, admin);
  },

  async requestPlotHold(buyer, layoutId, plotId, input = {}) {
    await this.expireStalePlotHolds(layoutId);
    const errors = validatePlotHoldRequest(input);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const layout = await PlotLayout.findById(layoutId);
    if (!layout || layout.status !== LAYOUT_STATUS.LIVE || layout.isHiddenByConsent) {
      throw ApiError.notFound('Live plot layout not found');
    }
    if (String(layout.seller) === buyer.id) {
      throw ApiError.badRequest('Sellers can place holds directly without requesting');
    }

    const plot = await Plot.findOne({ _id: plotId, layout: layout._id });
    if (!plot) throw ApiError.notFound('Plot not found');
    if (plot.status !== PLOT_STATUS.AVAILABLE) {
      throw ApiError.badRequest(`Plot ${plot.plotNumber} is currently ${plot.status}`);
    }

    plot.hold.status = PLOT_HOLD_REQUEST_STATUS.REQUESTED;
    plot.hold.requestedBy = buyer.id;
    plot.hold.requestedAt = new Date();
    plot.hold.requestNote = String(input.note || '').trim();
    await plot.save();

    await notificationService.create({
      userId: layout.seller,
      type: 'enquiry_received',
      title: `Hold requested on Plot ${plot.plotNumber} (${layout.title})`,
      body: plot.hold.requestNote || 'A buyer requested a 24-hour timed hold on this plot.',
      link: '/dashboard',
      metadata: { layoutId: layout.id, plotId: plot.id },
    });

    return this.getLayoutById(layout.id, buyer);
  },

  async placeOrApproveHold(actor, layoutId, plotId, input = {}) {
    await this.expireStalePlotHolds(layoutId);
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    if (!isAdmin(actor) && !isLayoutSeller(actor, layout)) {
      throw ApiError.forbidden('Only the layout seller or admin can place or approve a plot hold');
    }

    const plot = await Plot.findOne({ _id: plotId, layout: layout._id });
    if (!plot) throw ApiError.notFound('Plot not found');
    if (![PLOT_STATUS.AVAILABLE, PLOT_STATUS.ON_HOLD].includes(plot.status)) {
      throw ApiError.badRequest(`Cannot place hold on a plot with status "${plot.status}"`);
    }

    const hoursRaw = Number(input.holdHours ?? layout.holdHours ?? env.plotHoldHours);
    const holdHours =
      Number.isFinite(hoursRaw) && hoursRaw >= 1 && hoursRaw <= 168 ? hoursRaw : env.plotHoldHours;

    const now = new Date();
    const expiresAt = new Date(now.getTime() + holdHours * 60 * 60 * 1000);
    const heldForUserId = input.heldByUserId || plot.hold?.requestedBy || actor.id;

    plot.status = PLOT_STATUS.ON_HOLD;
    plot.hold.status = PLOT_HOLD_REQUEST_STATUS.APPROVED;
    plot.hold.heldBy = heldForUserId;
    plot.hold.approvedBy = actor.id;
    plot.hold.startsAt = now;
    plot.hold.expiresAt = expiresAt;
    plot.hold.releasedAt = null;
    await plot.save();

    if (plot.hold.requestedBy && String(plot.hold.requestedBy) !== actor.id) {
      await notificationService.create({
        userId: plot.hold.requestedBy,
        type: 'enquiry_reply',
        title: `Plot ${plot.plotNumber} hold approved (${holdHours}h)`,
        body: `Your hold on Plot ${plot.plotNumber} in ${layout.title} is active until ${expiresAt.toLocaleString()}.`,
        link: `/layouts/${layout.id}`,
      });
    }

    await auditService.record({
      actor,
      action: 'plot.hold_placed',
      targetType: 'Plot',
      targetId: plot.id,
      summary: `Placed ${holdHours}h hold on plot ${plot.plotNumber} until ${expiresAt.toISOString()}`,
    });

    return this.getLayoutById(layout.id, actor);
  },

  async releaseHold(actor, layoutId, plotId) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    if (!isAdmin(actor) && !isLayoutSeller(actor, layout)) {
      throw ApiError.forbidden('Only the layout seller or admin can release a plot hold');
    }

    const plot = await Plot.findOne({ _id: plotId, layout: layout._id });
    if (!plot) throw ApiError.notFound('Plot not found');

    const prevRequester = plot.hold?.requestedBy;
    plot.status = PLOT_STATUS.AVAILABLE;
    plot.hold.status = PLOT_HOLD_REQUEST_STATUS.RELEASED;
    plot.hold.releasedAt = new Date();
    plot.hold.expiresAt = null;
    plot.hold.heldBy = null;
    await plot.save();

    if (prevRequester && String(prevRequester) !== actor.id) {
      await notificationService.create({
        userId: prevRequester,
        type: 'enquiry_reply',
        title: `Plot ${plot.plotNumber} hold released`,
        body: `Plot ${plot.plotNumber} in ${layout.title} is back to available status.`,
        link: `/layouts/${layout.id}`,
      });
    }

    await auditService.record({
      actor,
      action: 'plot.hold_released',
      targetType: 'Plot',
      targetId: plot.id,
      summary: `Released hold on plot ${plot.plotNumber}`,
    });

    return this.getLayoutById(layout.id, actor);
  },

  async sendEnquiry(buyer, layoutId, input = {}) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout || layout.status !== LAYOUT_STATUS.LIVE || layout.isHiddenByConsent) {
      throw ApiError.notFound('Live plot layout not found');
    }

    let plot = null;
    if (input.plotId) {
      plot = await Plot.findOne({ _id: input.plotId, layout: layout._id });
      if (!plot) throw ApiError.notFound('Plot not found in this layout');
    }

    return leadsService.createForLayoutPlot({ buyer, layout, plot, input });
  },

  async withdrawConsent(seller, layoutId) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    if (!isAdmin(seller) && !isLayoutSeller(seller, layout)) {
      throw ApiError.forbidden('You do not own this plot layout');
    }

    layout.isHiddenByConsent = true;
    layout.status = LAYOUT_STATUS.HIDDEN;
    layout.sellerConsent.withdrawnAt = new Date();
    await layout.save();

    await auditService.record({
      actor: seller,
      action: 'layout.consent_withdrawn',
      targetType: 'PlotLayout',
      targetId: layout.id,
      summary: `Withdrew contact-sharing consent for layout "${layout.title}"`,
    });

    return this.getLayoutById(layout.id, seller);
  },

  async geocodeLocation(rawQuery = '') {
    const q = String(rawQuery || '').trim();
    if (q.length < 2 || q.length > 160) {
      throw ApiError.badRequest('Enter a location or coordinates (2 to 160 characters)');
    }

    const round6 = (n) => Math.round(Number(n) * 1e6) / 1e6;

    // 1. Direct "lat, lng" or "lat lng" coordinate input
    const coordMatch = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (coordMatch) {
      const lat = round6(coordMatch[1]);
      const lng = round6(coordMatch[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -85 && lat <= 85 && lng >= -180 && lng <= 180) {
        return [{ label: `GPS Pin (${lat}, ${lng})`, lat, lng }];
      }
    }

    // 2. Local gazetteer matches (fast & offline-resilient)
    const lower = q.toLowerCase();
    const tokens = lower.split(/[\s,]+/).filter((t) => t.length >= 2);
    const localMatches = LOCALITY_GAZETTEER.filter(
      (item) =>
        item.label.toLowerCase().includes(lower) ||
        item.keys.some((k) => lower.includes(k) || k.includes(lower)) ||
        (tokens.length > 0 && tokens.every((t) => item.label.toLowerCase().includes(t))),
    ).map((item) => ({
      label: item.label,
      lat: item.lat,
      lng: item.lng,
    }));

    // 3. Query OpenStreetMap Nominatim with compliant headers unless running isolated unit tests offline
    if (env.nodeEnv !== 'test') {
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`;
        const res = await fetch(url, {
          headers: {
            Accept: 'application/json',
            'Accept-Language': 'en',
            'User-Agent': 'UniiHub-PropertyPlatform/1.0 (https://uniihub.local)',
          },
          signal: AbortSignal.timeout(4500),
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && data.length > 0) {
            const remote = data
              .map((row) => ({
                label: String(row.display_name || q).slice(0, 140),
                lat: round6(row.lat),
                lng: round6(row.lon),
              }))
              .filter(
                (r) =>
                  Number.isFinite(r.lat) &&
                  Number.isFinite(r.lng) &&
                  r.lat >= -85 &&
                  r.lat <= 85 &&
                  r.lng >= -180 &&
                  r.lng <= 180,
              );
            if (remote.length > 0) return remote.slice(0, 5);
          }
        }
      } catch {
        // Fall back cleanly to local gazetteer if external network is unavailable or throttled
      }
    }

    return localMatches.slice(0, 5);
  },
};

// Register Phase 4 layout unlock target resolver
paymentsService.registerTargetResolver(UNLOCK_TARGET_TYPES.LAYOUT, {
  async checkAvailability(layoutId, buyerId) {
    const layout = await PlotLayout.findById(layoutId).populate('seller', 'isBlocked isActive');
    if (!layout) return { available: false, reason: 'Plot layout not found' };
    if (layout.status !== LAYOUT_STATUS.LIVE) {
      return { available: false, reason: `Layout is ${layout.status} and cannot be unlocked` };
    }
    if (layout.isHiddenByConsent || !layout.sellerConsent?.accepted) {
      return { available: false, reason: 'Seller contact-sharing consent is not active' };
    }
    if (layout.seller?.isBlocked || layout.seller?.isActive === false) {
      return { available: false, reason: 'Seller account is inactive or blocked' };
    }
    if (String(layout.seller?._id ?? layout.seller) === String(buyerId)) {
      return { available: false, reason: 'You cannot unlock your own layout' };
    }
    return {
      available: true,
      title: `${layout.title} (Full Layout Satellite Map & Contacts)`,
      sellerId: String(layout.seller?._id ?? layout.seller),
    };
  },

  async onUnlockGranted({ targetId, buyerId, sellerId }) {
    const layout = await PlotLayout.findById(targetId);
    if (!layout) return;
    await leadsService.recordPaidUnlock({
      layoutId: targetId,
      propertyTitle: layout.title,
      buyerId,
      sellerId,
    });
  },

  async onUnlockRevoked({ targetId, buyerId, reason }) {
    await notificationService.create({
      userId: buyerId,
      type: 'verification_update',
      title: 'Layout unlock access revoked after refund',
      body: reason || 'A full refund was processed, so satellite map and contact access was removed.',
      link: `/layouts/${targetId}`,
    });
  },
});
