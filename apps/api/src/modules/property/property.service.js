import crypto from 'node:crypto';
import {
  ACTIVE_PROPERTY_STATUSES,
  ALL_PROPERTY_STATUSES,
  CONSENT_TERMS_VERSION,
  FILE_CATEGORIES,
  MAX_COMPARE_PROPERTIES,
  MODERATION_STATUS,
  PROPERTY_STATUS,
  REPORT_STATUS,
  ROLES,
  UNLOCK_TARGET_TYPES,
  VERIFICATION_STATUS,
  isPremiumPlanActive,
  hasAdminScope,
  validateAdminDecision,
  validateProperty,
  validateReportInput,
  validateSellerStatusChange,
} from '@uniihub/shared';
import { env } from '../../config/env.js';
import { adminService } from '../../core/admin/index.js';
import { auditService } from '../../core/audit/index.js';
import { filesService } from '../../core/files/index.js';
import { leadsService } from '../../core/leads/index.js';
import {
  doesPropertyMatchUserPrefs,
  emailService,
  notificationService,
} from '../../core/notifications/index.js';
import { paymentsService } from '../../core/payments/index.js';
import { plansService } from '../../core/plans/index.js';
import { usersService } from '../../core/users/index.js';
import { ApiError } from '../../utils/ApiError.js';
import { Property } from './property.model.js';
import { PropertyReport } from './report.model.js';
import { Shortlist } from './shortlist.model.js';

const OWNER_POPULATE =
  'name email phone roles mobileVerified identityVerification plan layoutUsedAt isBlocked isActive';
const MEDIA_POPULATE = 'category visibility originalName mimeType sizeBytes moderationStatus';

const isAdmin = (user) => hasAdminScope(user, 'operations');
const ownerIdOf = (property) => String(property.owner?._id ?? property.owner ?? '');
const isOwner = (user, property) => Boolean(user) && ownerIdOf(property) === user.id;

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toNullableNum(val) {
  if (val === undefined || val === null || val === '') return null;
  return Number(val);
}

function computeDuplicateFingerprint(doc) {
  const norm = (v) =>
    String(v || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  const city = norm(doc.city);
  const locality = norm(doc.locality);
  const exact = norm(doc.exactAddress);
  if (!city || !locality || !exact) return '';
  const raw = [
    city,
    locality,
    norm(doc.type),
    norm(doc.listingType),
    String(doc.area ?? ''),
    String(doc.bedrooms ?? ''),
    exact,
  ].join('|');
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24);
}

function resolvePropertyPromotion(property, promoFlags = null, premiumSponsoredEnabled = true) {
  const propId = String(property?._id ?? property?.id ?? '');
  const ownerId = String(property?.owner?._id ?? property?.owner ?? '');
  const hasSponsoredCampaign = Boolean(promoFlags?.sponsoredPropertyIds?.has(propId));
  const hasPlanSponsored =
    Boolean(premiumSponsoredEnabled) &&
    Boolean(property?.owner && isPremiumPlanActive(property.owner.plan));
  const isSponsored = Boolean(hasSponsoredCampaign || hasPlanSponsored);
  const isFeatured = Boolean(
    promoFlags?.featuredPropertyIds?.has(propId) ||
      (ownerId && promoFlags?.featuredBrokerIds?.has(ownerId)),
  );
  // Display priority: 2 = Sponsored, 1 = Featured, 0 = Regular
  const promotionRank = isSponsored ? 2 : isFeatured ? 1 : 0;
  return { isSponsored, isFeatured, promotionRank };
}

async function countSellerActiveListings(sellerId) {
  await Property.updateMany(
    {
      owner: sellerId,
      status: PROPERTY_STATUS.LIVE,
      expiresAt: { $ne: null, $lte: new Date() },
    },
    { $set: { status: PROPERTY_STATUS.EXPIRED } },
  );
  return Property.countDocuments({
    owner: sellerId,
    status: { $in: ACTIVE_PROPERTY_STATUSES },
  });
}

function isPubliclyVisible(property) {
  if (!property) return false;
  if (property.status !== PROPERTY_STATUS.LIVE) return false;
  if (property.isHiddenByConsent || !property.sellerConsent?.accepted) return false;
  if (property.owner && (property.owner.isBlocked || property.owner.isActive === false)) {
    return false;
  }
  if (property.expiresAt && property.expiresAt.getTime() <= Date.now()) return false;
  return true;
}

/**
 * Central property serializer enforcing strict PII, address, coordinate, and media rules.
 * Public responses NEVER contain owner name, phone, email, exactAddress, coordinates,
 * unapproved photos/brochures, or private ownership document IDs.
 */
export function serializeProperty(
  property,
  viewer = null,
  { hasPaidUnlock = false, promoFlags = null, premiumSponsoredEnabled = true } = {},
) {
  const privileged = isOwner(viewer, property) || isAdmin(viewer);
  const ownerDoc = property.owner && property.owner._id ? property.owner : null;
  const { isSponsored, isFeatured } = resolvePropertyPromotion(
    property,
    promoFlags,
    premiumSponsoredEnabled,
  );
  const consentAndSellerActive = Boolean(
    property.sellerConsent?.accepted &&
      !property.isHiddenByConsent &&
      (!ownerDoc || (!ownerDoc.isBlocked && ownerDoc.isActive !== false)),
  );
  const revealToPaidBuyer = Boolean(!privileged && hasPaidUnlock && consentAndSellerActive);

  const approvedPhotos = (property.photos || [])
    .filter((f) => f && f.moderationStatus === MODERATION_STATUS.APPROVED)
    .map((f) => ({
      id: String(f._id ?? f.id),
      url: `/api/v1/files/media/${String(f._id ?? f.id)}`,
      mimeType: f.mimeType,
      originalName: f.originalName,
    }));

  const brochureApproved =
    property.brochure && property.brochure.moderationStatus === MODERATION_STATUS.APPROVED
      ? {
          id: String(property.brochure._id ?? property.brochure.id),
          url: `/api/v1/files/media/${String(property.brochure._id ?? property.brochure.id)}`,
          originalName: property.brochure.originalName,
          mimeType: property.brochure.mimeType,
        }
      : null;

  const base = {
    id: String(property._id ?? property.id),
    shareSlug: property.shareSlug,
    title: property.title,
    description: property.description,
    type: property.type,
    listingType: property.listingType,
    price: property.price,
    deposit: property.deposit,
    furnishing: property.furnishing,
    availableFrom: property.availableFrom,
    city: property.city,
    locality: property.locality,
    area: property.area,
    bedrooms: property.bedrooms,
    bathrooms: property.bathrooms,
    facing: property.facing,
    amenities: Array.isArray(property.amenities) ? property.amenities : [],
    highlights: Array.isArray(property.highlights) ? property.highlights : [],
    listedByRole: property.listedByRole,
    status: property.status,
    isSponsored,
    isFeatured,
    verificationBadges: {
      mobile: Boolean(ownerDoc?.mobileVerified),
      identity: ownerDoc?.identityVerification?.status === VERIFICATION_STATUS.VERIFIED,
      documents: property.verification?.documents?.status === VERIFICATION_STATUS.VERIFIED,
      siteVisit: property.verification?.siteVisit?.status === VERIFICATION_STATUS.VERIFIED,
    },
    photos: approvedPhotos,
    brochure: brochureApproved,
    contactProtected: !revealToPaidBuyer && !privileged,
    contactUnlocked: revealToPaidBuyer,
    unlockEligible: Boolean(!privileged && !revealToPaidBuyer && isPubliclyVisible(property)),
    createdAt: property.createdAt,
    updatedAt: property.updatedAt,
  };

  if (revealToPaidBuyer) {
    return {
      ...base,
      exactAddress: property.exactAddress,
      coordinates:
        property.coordinates?.lat != null && property.coordinates?.lng != null
          ? { lat: property.coordinates.lat, lng: property.coordinates.lng }
          : null,
      ...(ownerDoc && {
        sellerContact: {
          name: ownerDoc.name,
          phone: ownerDoc.phone,
          email: ownerDoc.email,
          listedByRole: property.listedByRole,
        },
      }),
    };
  }

  if (!privileged) {
    return base;
  }

  const allPhotos = (property.photos || [])
    .filter(Boolean)
    .map((f) => ({
      id: String(f._id ?? f.id),
      url: `/api/v1/files/media/${String(f._id ?? f.id)}`,
      mimeType: f.mimeType,
      originalName: f.originalName,
      moderationStatus: f.moderationStatus,
    }));

  const rawBrochure = property.brochure
    ? {
        id: String(property.brochure._id ?? property.brochure.id),
        url: `/api/v1/files/media/${String(property.brochure._id ?? property.brochure.id)}`,
        originalName: property.brochure.originalName,
        mimeType: property.brochure.mimeType,
        moderationStatus: property.brochure.moderationStatus,
      }
    : null;

  const ownershipDocs = (property.ownershipDocs || [])
    .filter(Boolean)
    .map((f) => ({
      id: String(f._id ?? f.id),
      originalName: f.originalName,
      mimeType: f.mimeType,
      moderationStatus: f.moderationStatus,
    }));

  return {
    ...base,
    isOwnerView: isOwner(viewer, property),
    exactAddress: property.exactAddress,
    coordinates:
      property.coordinates?.lat != null && property.coordinates?.lng != null
        ? { lat: property.coordinates.lat, lng: property.coordinates.lng }
        : null,
    photos: allPhotos,
    brochure: rawBrochure,
    ownershipDocs,
    rejectionReason: property.rejectionReason,
    isReapproval: property.isReapproval,
    changedFields: property.changedFields,
    lastConfirmedAt: property.lastConfirmedAt,
    expiresAt: property.expiresAt,
    sellerConsent: property.sellerConsent,
    isHiddenByConsent: property.isHiddenByConsent,
    verification: property.verification,
    duplicateFlagged: property.duplicateFlagged,
    ...(isAdmin(viewer) &&
      ownerDoc && {
        sellerAccount: {
          id: String(ownerDoc._id),
          name: ownerDoc.name,
          email: ownerDoc.email,
          phone: ownerDoc.phone,
          roles: ownerDoc.roles,
          mobileVerified: ownerDoc.mobileVerified,
          identityVerification: ownerDoc.identityVerification,
          isBlocked: ownerDoc.isBlocked,
        },
      }),
  };
}

function populatePropertyQuery(query) {
  return query
    .populate('owner', OWNER_POPULATE)
    .populate('photos', MEDIA_POPULATE)
    .populate('brochure', MEDIA_POPULATE)
    .populate('ownershipDocs', MEDIA_POPULATE);
}

async function validateAndResolveSellerFiles(userId, input) {
  const resolved = {};
  if (input.photoIds !== undefined) {
    if (input.photoIds.length > 15) {
      throw ApiError.badRequest('A listing can have at most 15 photos');
    }
    await filesService.findOwnedAssets(userId, input.photoIds, FILE_CATEGORIES.PHOTO);
    resolved.photos = input.photoIds;
  }
  if (input.brochureId !== undefined) {
    if (input.brochureId === null || input.brochureId === '') {
      resolved.brochure = null;
    } else {
      await filesService.findOwnedAssets(userId, [input.brochureId], FILE_CATEGORIES.BROCHURE);
      resolved.brochure = input.brochureId;
    }
  }
  if (input.ownershipDocIds !== undefined) {
    if (input.ownershipDocIds.length > 10) {
      throw ApiError.badRequest('A listing can have at most 10 ownership documents');
    }
    await filesService.findOwnedAssets(
      userId,
      input.ownershipDocIds,
      FILE_CATEGORIES.OWNERSHIP_DOC,
    );
    resolved.ownershipDocs = input.ownershipDocIds;
  }
  return resolved;
}

function normalizeInputFields(input) {
  const data = {};
  if (input.title !== undefined) data.title = String(input.title).trim();
  if (input.description !== undefined) data.description = String(input.description).trim();
  if (input.type !== undefined) data.type = input.type;
  if (input.listingType !== undefined) data.listingType = input.listingType;
  if (input.price !== undefined) data.price = Number(input.price) || 0;
  if (input.deposit !== undefined) data.deposit = toNullableNum(input.deposit);
  if (input.furnishing !== undefined) data.furnishing = input.furnishing || '';
  if (input.availableFrom !== undefined) {
    data.availableFrom = input.availableFrom ? new Date(input.availableFrom) : null;
  }
  if (input.city !== undefined) data.city = String(input.city).trim();
  if (input.locality !== undefined) data.locality = String(input.locality).trim();
  // Backward-compatible fallback if legacy `address` field is sent
  const rawExact = input.exactAddress !== undefined ? input.exactAddress : input.address;
  if (rawExact !== undefined) data.exactAddress = String(rawExact).trim();
  if (input.coordinates !== undefined) {
    data.coordinates = input.coordinates
      ? { lat: Number(input.coordinates.lat), lng: Number(input.coordinates.lng) }
      : { lat: null, lng: null };
  }
  if (input.area !== undefined) data.area = toNullableNum(input.area);
  if (input.bedrooms !== undefined) data.bedrooms = toNullableNum(input.bedrooms);
  if (input.bathrooms !== undefined) data.bathrooms = toNullableNum(input.bathrooms);
  if (input.facing !== undefined) data.facing = input.facing || '';
  if (Array.isArray(input.amenities)) {
    data.amenities = input.amenities
      .map((x) => String(x || '').trim())
      .filter(Boolean)
      .slice(0, 30);
  }
  if (Array.isArray(input.highlights)) {
    data.highlights = input.highlights
      .map((x) => String(x || '').trim())
      .filter(Boolean)
      .slice(0, 30);
  }
  return data;
}

function detectImportantChanges(property, patch, resolvedFiles) {
  const changed = [];
  const compareScalar = (field, nextVal) => {
    if (nextVal === undefined) return;
    const prev = property[field];
    const prevStr = prev instanceof Date ? prev.toISOString() : String(prev ?? '');
    const nextStr = nextVal instanceof Date ? nextVal.toISOString() : String(nextVal ?? '');
    if (prevStr !== nextStr) changed.push(field);
  };

  for (const f of [
    'title',
    'description',
    'type',
    'listingType',
    'price',
    'deposit',
    'furnishing',
    'city',
    'locality',
    'exactAddress',
    'area',
    'bedrooms',
    'bathrooms',
    'facing',
  ]) {
    compareScalar(f, patch[f]);
  }

  if (patch.coordinates !== undefined) {
    const prevLat = property.coordinates?.lat ?? null;
    const prevLng = property.coordinates?.lng ?? null;
    if (prevLat !== patch.coordinates.lat || prevLng !== patch.coordinates.lng) {
      changed.push('coordinates');
    }
  }

  const sameIds = (a = [], b = []) =>
    a.map((x) => String(x?._id ?? x)).join(',') === b.map(String).join(',');

  if (resolvedFiles.photos !== undefined && !sameIds(property.photos, resolvedFiles.photos)) {
    changed.push('photos');
  }
  if (
    resolvedFiles.brochure !== undefined &&
    String(property.brochure?._id ?? property.brochure ?? '') !== String(resolvedFiles.brochure ?? '')
  ) {
    changed.push('brochure');
  }
  if (
    resolvedFiles.ownershipDocs !== undefined &&
    !sameIds(property.ownershipDocs, resolvedFiles.ownershipDocs)
  ) {
    changed.push('ownershipDocs');
  }

  return changed;
}

async function checkDuplicateFlag(propertyDoc, excludeId = null) {
  const fp = computeDuplicateFingerprint(propertyDoc);
  if (!fp) return { fingerprint: '', flagged: false };
  const query = {
    duplicateFingerprint: fp,
    status: { $nin: [PROPERTY_STATUS.REJECTED] },
    ...(excludeId && { _id: { $ne: excludeId } }),
  };
  const clash = await Property.exists(query);
  return { fingerprint: fp, flagged: Boolean(clash) };
}

export const propertyService = {
  async expireStaleListings(actor = null) {
    const res = await Property.updateMany(
      {
        status: PROPERTY_STATUS.LIVE,
        expiresAt: { $ne: null, $lte: new Date() },
      },
      { $set: { status: PROPERTY_STATUS.EXPIRED } },
    );

    if (actor && res.modifiedCount > 0) {
      await auditService.record({
        actor,
        action: 'property.expired_sweep',
        targetType: 'Property',
        targetId: 'batch',
        summary: `Expired ${res.modifiedCount} unconfirmed listings past 15-day window`,
        metadata: { expiredCount: res.modifiedCount },
      });
    }
    return { expiredCount: res.modifiedCount };
  },

  async create(user, input = {}) {
    const isDraft = input.asDraft === true || input.status === PROPERTY_STATUS.DRAFT;
    const normalizedForValidation = {
      ...input,
      exactAddress: input.exactAddress ?? input.address,
    };
    const errors = validateProperty(normalizedForValidation, {
      isDraft,
      requireConsent: !isDraft,
    });
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const sellerId = user.id;
    const resolvedFiles = await validateAndResolveSellerFiles(sellerId, input);
    const fields = normalizeInputFields(input);
    const listedByRole = user.roles.includes(ROLES.BROKER) ? ROLES.BROKER : ROLES.OWNER;

    const draftDoc = { ...fields, ...resolvedFiles };
    const { fingerprint, flagged } = await checkDuplicateFlag(draftDoc);

    const persistListing = async () => {
      const now = new Date();
      return Property.create({
        ...draftDoc,
        owner: sellerId,
        listedByRole,
        status: isDraft ? PROPERTY_STATUS.DRAFT : PROPERTY_STATUS.PENDING,
        sellerConsent: !isDraft
          ? {
              accepted: true,
              acceptedAt: now,
              termsVersion: CONSENT_TERMS_VERSION,
              withdrawnAt: null,
            }
          : {
              accepted: false,
              acceptedAt: null,
              termsVersion: '',
              withdrawnAt: null,
            },
        isHiddenByConsent: false,
        verification: {
          documents: {
            status: resolvedFiles.ownershipDocs?.length
              ? VERIFICATION_STATUS.PENDING
              : VERIFICATION_STATUS.NONE,
          },
          siteVisit: { status: VERIFICATION_STATUS.NONE },
        },
        duplicateFingerprint: fingerprint,
        duplicateFlagged: flagged,
      });
    };

    const created = isDraft
      ? await persistListing()
      : await plansService.withSellerActiveSlot(
          sellerId,
          countSellerActiveListings,
          persistListing,
        );

    const populated = await populatePropertyQuery(Property.findById(created._id));
    if (populated.status === PROPERTY_STATUS.PENDING && populated.owner?.email) {
      await emailService.sendTemplateEmailSafe({
        toEmail: populated.owner.email,
        toName: populated.owner.name,
        template: 'property_status',
        variables: {
          name: populated.owner.name,
          subject: `Property Submitted for Approval — ${populated.title}`,
          heading: 'Your property listing was submitted for review',
          message:
            'Thank you for submitting your property on UniiHub. Our moderation team will review your listing and documents shortly.',
          details: [
            { label: 'Listing Title', value: populated.title },
            { label: 'Location', value: `${populated.locality}, ${populated.city}` },
            { label: 'Status', value: 'Pending Approval' },
          ],
          ctaLabel: 'View My Listings',
          ctaUrl: '/dashboard',
        },
        dedupeKey: `prop:submitted:${populated.id}`,
        tags: ['property'],
      });
    }
    return serializeProperty(populated, user);
  },

  async update(id, user, input = {}) {
    const property = await populatePropertyQuery(Property.findById(id));
    if (!property) throw ApiError.notFound('Property not found');
    if (!isOwner(user, property) && !isAdmin(user)) {
      throw ApiError.forbidden('You can only edit your own listings');
    }

    const submittingNow = input.submit === true || input.status === PROPERTY_STATUS.PENDING;
    const staysDraft = property.status === PROPERTY_STATUS.DRAFT && !submittingNow;

    const resolvedFiles = await validateAndResolveSellerFiles(ownerIdOf(property), input);
    const patch = normalizeInputFields(input);

    // Build merged snapshot for full validation when not staying in draft
    const mergedForValidation = {
      title: patch.title ?? property.title,
      description: patch.description ?? property.description,
      type: patch.type ?? property.type,
      listingType: patch.listingType ?? property.listingType,
      price: patch.price ?? property.price,
      deposit: patch.deposit !== undefined ? patch.deposit : property.deposit,
      furnishing: patch.furnishing !== undefined ? patch.furnishing : property.furnishing,
      availableFrom:
        patch.availableFrom !== undefined ? patch.availableFrom : property.availableFrom,
      city: patch.city ?? property.city,
      locality: patch.locality ?? property.locality,
      exactAddress: patch.exactAddress ?? property.exactAddress,
      coordinates:
        patch.coordinates !== undefined
          ? patch.coordinates.lat != null
            ? patch.coordinates
            : undefined
          : property.coordinates?.lat != null
            ? property.coordinates
            : undefined,
      area: patch.area !== undefined ? patch.area : property.area,
      bedrooms: patch.bedrooms !== undefined ? patch.bedrooms : property.bedrooms,
      bathrooms: patch.bathrooms !== undefined ? patch.bathrooms : property.bathrooms,
      facing: patch.facing !== undefined ? patch.facing : property.facing,
      consentAccepted:
        input.consentAccepted === true ||
        (property.sellerConsent?.accepted === true &&
          property.sellerConsent?.termsVersion === CONSENT_TERMS_VERSION &&
          !property.isHiddenByConsent),
    };

    const errors = validateProperty(mergedForValidation, {
      isDraft: staysDraft,
      requireConsent: !staysDraft && !isAdmin(user),
    });
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const importantChanges = detectImportantChanges(property, patch, resolvedFiles);
    Object.assign(property, patch, resolvedFiles);

    if (input.consentAccepted === true && !isAdmin(user)) {
      property.sellerConsent = {
        accepted: true,
        acceptedAt: new Date(),
        termsVersion: CONSENT_TERMS_VERSION,
        withdrawnAt: null,
      };
      property.isHiddenByConsent = false;
    }

    if (resolvedFiles.ownershipDocs !== undefined) {
      property.verification.documents.status = resolvedFiles.ownershipDocs.length
        ? VERIFICATION_STATUS.PENDING
        : VERIFICATION_STATUS.NONE;
    }

    if (!property.duplicateClearedByAdmin) {
      const { fingerprint, flagged } = await checkDuplicateFlag(property, property._id);
      property.duplicateFingerprint = fingerprint;
      property.duplicateFlagged = flagged;
    }

    const entersActiveSlot =
      !isAdmin(user) &&
      submittingNow &&
      !ACTIVE_PROPERTY_STATUSES.includes(property.status);

    if (!isAdmin(user)) {
      if (
        submittingNow &&
        [PROPERTY_STATUS.DRAFT, PROPERTY_STATUS.REJECTED, PROPERTY_STATUS.EXPIRED].includes(
          property.status,
        )
      ) {
        property.status = PROPERTY_STATUS.PENDING;
        property.rejectionReason = '';
      } else if (
        [PROPERTY_STATUS.LIVE, PROPERTY_STATUS.ON_HOLD].includes(property.status) &&
        importantChanges.length > 0
      ) {
        // Important edits on a live / on-hold listing require admin re-approval
        property.status = PROPERTY_STATUS.PENDING;
        property.isReapproval = true;
        property.changedFields = importantChanges;
        property.reviewedBy = null;
        property.reviewedAt = null;
      }
    }

    if (entersActiveSlot) {
      await plansService.withSellerActiveSlot(
        ownerIdOf(property),
        countSellerActiveListings,
        () => property.save(),
      );
    } else {
      await property.save();
    }

    if (isAdmin(user) && property.status === PROPERTY_STATUS.LIVE) {
      const pendingMediaIds = [
        ...(property.photos || []).filter((f) => f && f.moderationStatus !== MODERATION_STATUS.REJECTED).map((f) => f._id ?? f),
        ...(property.brochure && property.brochure.moderationStatus !== MODERATION_STATUS.REJECTED
          ? [property.brochure._id ?? property.brochure]
          : []),
      ];
      if (pendingMediaIds.length > 0) {
        await filesService.setModerationStatus(pendingMediaIds, user, MODERATION_STATUS.APPROVED);
      }
    }

    const refreshed = await populatePropertyQuery(Property.findById(property._id));
    return serializeProperty(refreshed, user);
  },

  async changeSellerStatus(id, user, body = {}) {
    const errors = validateSellerStatusChange(body);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const property = await populatePropertyQuery(Property.findById(id));
    if (!property) throw ApiError.notFound('Property not found');
    if (!isOwner(user, property)) {
      throw ApiError.forbidden('You can only update status on your own listings');
    }

    const next = body.status;
    const current = property.status;

    if (next === PROPERTY_STATUS.SOLD && property.listingType !== 'sale') {
      throw ApiError.badRequest('Only sale listings can be marked sold');
    }
    if (next === PROPERTY_STATUS.RENTED && property.listingType !== 'rent') {
      throw ApiError.badRequest('Only rental listings can be marked rented');
    }

    if (next === PROPERTY_STATUS.ON_HOLD) {
      if (current !== PROPERTY_STATUS.LIVE) {
        throw ApiError.badRequest('Only live listings can be placed on hold');
      }
      property.status = PROPERTY_STATUS.ON_HOLD;
    } else if (next === PROPERTY_STATUS.LIVE) {
      if (current !== PROPERTY_STATUS.ON_HOLD) {
        throw ApiError.badRequest('Only on-hold listings can be resumed directly to live');
      }
      if (property.isHiddenByConsent || !property.sellerConsent?.accepted) {
        throw ApiError.badRequest('Restore contact-sharing consent before making the listing live');
      }
      if (property.expiresAt && property.expiresAt.getTime() <= Date.now()) {
        property.status = PROPERTY_STATUS.EXPIRED;
        await property.save();
        throw ApiError.badRequest('Listing passed its 15-day confirmation window and must be reconfirmed');
      }
      property.status = PROPERTY_STATUS.LIVE;
    } else if ([PROPERTY_STATUS.SOLD, PROPERTY_STATUS.RENTED].includes(next)) {
      if (![PROPERTY_STATUS.LIVE, PROPERTY_STATUS.ON_HOLD].includes(current)) {
        throw ApiError.badRequest('Only live or on-hold listings can be marked sold or rented');
      }
      property.status = next;
    }

    await property.save();

    if (property.owner?.email) {
      await emailService.sendTemplateEmailSafe({
        toEmail: property.owner.email,
        toName: property.owner.name,
        template: 'property_status',
        variables: {
          name: property.owner.name,
          subject: `Listing Status Updated (${property.status}) — ${property.title}`,
          heading: `Listing marked as ${property.status.replace(/_/g, ' ')}`,
          message: `The status of your property "${property.title}" has been updated to ${property.status.replace(/_/g, ' ')}.`,
          details: [
            { label: 'Listing Title', value: property.title },
            { label: 'New Status', value: property.status.replace(/_/g, ' ') },
          ],
          ctaLabel: 'Manage Listing',
          ctaUrl: `/properties/${property.id}`,
        },
        dedupeKey: `prop:seller-status:${property.id}:${property.status}`,
        tags: ['property'],
      });
    }

    return serializeProperty(property, user);
  },

  async withdrawConsent(id, user) {
    const property = await populatePropertyQuery(Property.findById(id));
    if (!property) throw ApiError.notFound('Property not found');
    if (!isOwner(user, property)) {
      throw ApiError.forbidden('You can only update consent on your own listings');
    }

    property.sellerConsent.accepted = false;
    property.sellerConsent.withdrawnAt = new Date();
    property.isHiddenByConsent = true;
    if ([PROPERTY_STATUS.LIVE, PROPERTY_STATUS.PENDING].includes(property.status)) {
      property.status = PROPERTY_STATUS.ON_HOLD;
    }
    await property.save();

    await auditService.record({
      actor: user,
      action: 'property.consent_withdrawn',
      targetType: 'Property',
      targetId: property.id,
      summary: `Seller withdrew contact-sharing consent and hid listing "${property.title}"`,
    });

    return serializeProperty(property, user);
  },

  async reconfirm(id, user) {
    const property = await populatePropertyQuery(Property.findById(id));
    if (!property) throw ApiError.notFound('Property not found');
    if (!isOwner(user, property)) {
      throw ApiError.forbidden('You can only reconfirm your own listings');
    }
    if (![PROPERTY_STATUS.LIVE, PROPERTY_STATUS.EXPIRED].includes(property.status)) {
      throw ApiError.badRequest('Only live or expired listings can be reconfirmed');
    }
    if (property.isHiddenByConsent || !property.sellerConsent?.accepted) {
      throw ApiError.badRequest('Contact-sharing consent is required to reconfirm a listing');
    }

    const wasInactive = !ACTIVE_PROPERTY_STATUSES.includes(property.status);
    const saveReconfirm = async () => {
      const now = new Date();
      property.status = PROPERTY_STATUS.LIVE;
      property.lastConfirmedAt = now;
      property.expiresAt = new Date(
        now.getTime() + env.reconfirmIntervalDays * 24 * 60 * 60 * 1000,
      );
      await property.save();
    };

    if (wasInactive) {
      await plansService.withSellerActiveSlot(
        user.id,
        countSellerActiveListings,
        saveReconfirm,
      );
    } else {
      await saveReconfirm();
    }

    await auditService.record({
      actor: user,
      action: 'property.reconfirmed',
      targetType: 'Property',
      targetId: property.id,
      summary: `Seller reconfirmed listing "${property.title}" for ${env.reconfirmIntervalDays} days`,
    });

    return serializeProperty(property, user);
  },

  async listPublic(query = {}) {
    await this.expireStaleListings();

    const filter = {
      status: PROPERTY_STATUS.LIVE,
      isHiddenByConsent: false,
      'sellerConsent.accepted': true,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    };

    if (query.city) filter.city = new RegExp(`^${escapeRegex(query.city)}$`, 'i');
    if (query.locality) filter.locality = new RegExp(escapeRegex(query.locality), 'i');
    if (query.type) {
      filter.type = String(query.type);
    } else if (query.category) {
      const cat = String(query.category).toLowerCase();
      if (cat === 'residential') filter.type = { $in: ['apartment', 'house', 'villa'] };
      else if (cat === 'commercial') filter.type = 'commercial';
      else if (cat === 'plots' || cat === 'plot' || cat === 'land') filter.type = 'plot';
    }
    if (query.listingType) filter.listingType = String(query.listingType);
    if (query.furnishing) filter.furnishing = String(query.furnishing);
    if (query.bedrooms !== undefined && query.bedrooms !== '') {
      filter.bedrooms = { $gte: Number(query.bedrooms) || 0 };
    }
    if (query.minPrice !== undefined && query.minPrice !== '') {
      filter.price = { ...filter.price, $gte: Number(query.minPrice) || 0 };
    }
    if (query.maxPrice !== undefined && query.maxPrice !== '') {
      filter.price = { ...filter.price, $lte: Number(query.maxPrice) || 0 };
    }
    if (query.minArea !== undefined && query.minArea !== '') {
      filter.area = { ...filter.area, $gte: Number(query.minArea) || 0 };
    }
    if (query.maxArea !== undefined && query.maxArea !== '') {
      filter.area = { ...filter.area, $lte: Number(query.maxArea) || 0 };
    }
    if (query.availableBefore) {
      const dt = new Date(query.availableBefore);
      if (!Number.isNaN(dt.getTime())) {
        filter.$and = [{ $or: [{ availableFrom: null }, { availableFrom: { $lte: dt } }] }];
      }
    }
    if (query.q) {
      const rx = new RegExp(escapeRegex(query.q), 'i');
      filter.$and = [...(filter.$and || []), { $or: [{ title: rx }, { locality: rx }, { city: rx }] }];
    }

    let sortObj = { createdAt: -1 };
    if (query.sort === 'price_asc') sortObj = { price: 1, createdAt: -1 };
    else if (query.sort === 'price_desc') sortObj = { price: -1, createdAt: -1 };
    else if (query.sort === 'area_desc') sortObj = { area: -1, createdAt: -1 };
    else if (query.sort === 'area_asc') sortObj = { area: 1, createdAt: -1 };

    const pageNum = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(query.limit) || 12));

    const [docs, promoFlags, plansMap] = await Promise.all([
      populatePropertyQuery(Property.find(filter).sort(sortObj)),
      adminService.getActivePromotionFlags(),
      plansService.getRuntimePlansMap(),
    ]);
    const premiumSponsoredEnabled = plansMap?.premium?.sponsoredPriority !== false;

    const visibleDocs = docs
      .filter(isPubliclyVisible)
      .sort(
        (a, b) =>
          resolvePropertyPromotion(b, promoFlags, premiumSponsoredEnabled).promotionRank -
          resolvePropertyPromotion(a, promoFlags, premiumSponsoredEnabled).promotionRank,
      );
    const total = visibleDocs.length;
    const paged = visibleDocs
      .slice((pageNum - 1) * pageSize, pageNum * pageSize)
      .map((p) =>
        serializeProperty(p, null, { promoFlags, premiumSponsoredEnabled }),
      );

    return {
      items: paged,
      total,
      page: pageNum,
      pages: Math.ceil(total / pageSize) || 1,
    };
  },

  async listMatches(user) {
    await this.expireStaleListings();
    const prefs = user.preferences?.user || {};
    const [docs, promoFlags, plansMap] = await Promise.all([
      populatePropertyQuery(
        Property.find({
          status: PROPERTY_STATUS.LIVE,
          isHiddenByConsent: false,
          'sellerConsent.accepted': true,
          owner: { $ne: user.id },
        }).sort({ createdAt: -1 }),
      ),
      adminService.getActivePromotionFlags(),
      plansService.getRuntimePlansMap(),
    ]);
    const premiumSponsoredEnabled = plansMap?.premium?.sponsoredPriority !== false;

    return docs
      .filter((p) => isPubliclyVisible(p) && doesPropertyMatchUserPrefs(p, prefs))
      .sort(
        (a, b) =>
          resolvePropertyPromotion(b, promoFlags, premiumSponsoredEnabled).promotionRank -
          resolvePropertyPromotion(a, promoFlags, premiumSponsoredEnabled).promotionRank,
      )
      .slice(0, 30)
      .map((p) => serializeProperty(p, null, { promoFlags, premiumSponsoredEnabled }));
  },

  async compare(idsParam = '') {
    await this.expireStaleListings();
    const ids = String(idsParam)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (ids.length < 2 || ids.length > MAX_COMPARE_PROPERTIES) {
      throw ApiError.badRequest(`Select between 2 and ${MAX_COMPARE_PROPERTIES} properties to compare`);
    }

    const [docs, promoFlags, plansMap] = await Promise.all([
      populatePropertyQuery(Property.find({ _id: { $in: ids } })),
      adminService.getActivePromotionFlags(),
      plansService.getRuntimePlansMap(),
    ]);
    const premiumSponsoredEnabled = plansMap?.premium?.sponsoredPriority !== false;
    const visible = docs.filter(isPubliclyVisible);
    return visible.map((p) => serializeProperty(p, null, { promoFlags, premiumSponsoredEnabled }));
  },

  async getById(id, viewer) {
    await this.expireStaleListings();
    const property = await populatePropertyQuery(Property.findById(id));
    if (!property) throw ApiError.notFound('Property not found');

    const privileged = isOwner(viewer, property) || isAdmin(viewer);
    const hasPaidUnlock =
      !privileged && viewer
        ? await paymentsService.hasActiveUnlock({
            userId: viewer.id,
            targetType: UNLOCK_TARGET_TYPES.PROPERTY,
            targetId: String(property._id),
          })
        : false;

    const consentAndSellerOk = Boolean(
      property.sellerConsent?.accepted &&
        !property.isHiddenByConsent &&
        (!property.owner || (!property.owner.isBlocked && property.owner.isActive !== false)),
    );

    if (!privileged && !isPubliclyVisible(property) && !(hasPaidUnlock && consentAndSellerOk)) {
      throw ApiError.notFound('Property not found');
    }

    if (!privileged) {
      await Property.updateOne({ _id: property._id }, { $inc: { viewsCount: 1 } });
    }

    const [promoFlags, plansMap] = await Promise.all([
      adminService.getActivePromotionFlags(),
      plansService.getRuntimePlansMap(),
    ]);
    const premiumSponsoredEnabled = plansMap?.premium?.sponsoredPriority !== false;

    return serializeProperty(property, privileged ? viewer : null, {
      hasPaidUnlock,
      promoFlags,
      premiumSponsoredEnabled,
    });
  },

  async getByShareSlug(slug, viewer) {
    await this.expireStaleListings();
    const property = await populatePropertyQuery(Property.findOne({ shareSlug: slug }));
    if (!property) throw ApiError.notFound('Shared property link is invalid or unavailable');

    const privileged = isOwner(viewer, property) || isAdmin(viewer);
    const hasPaidUnlock =
      !privileged && viewer
        ? await paymentsService.hasActiveUnlock({
            userId: viewer.id,
            targetType: UNLOCK_TARGET_TYPES.PROPERTY,
            targetId: String(property._id),
          })
        : false;

    const consentAndSellerOk = Boolean(
      property.sellerConsent?.accepted &&
        !property.isHiddenByConsent &&
        (!property.owner || (!property.owner.isBlocked && property.owner.isActive !== false)),
    );

    if (!privileged && !isPubliclyVisible(property) && !(hasPaidUnlock && consentAndSellerOk)) {
      throw ApiError.notFound('Shared property link is invalid or unavailable');
    }
    if (!privileged) {
      await Property.updateOne({ _id: property._id }, { $inc: { viewsCount: 1 } });
    }
    const [promoFlags, plansMap] = await Promise.all([
      adminService.getActivePromotionFlags(),
      plansService.getRuntimePlansMap(),
    ]);
    const premiumSponsoredEnabled = plansMap?.premium?.sponsoredPriority !== false;
    return serializeProperty(property, privileged ? viewer : null, {
      hasPaidUnlock,
      promoFlags,
      premiumSponsoredEnabled,
    });
  },

  async getSellerPlanUsage(user) {
    await this.expireStaleListings();
    const grouped = await Property.aggregate([
      { $match: { owner: user._id } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);

    const statusCounts = Object.fromEntries(ALL_PROPERTY_STATUSES.map((s) => [s, 0]));
    for (const row of grouped) {
      if (statusCounts[row._id] !== undefined) statusCounts[row._id] = row.count;
    }

    const activeCount = ACTIVE_PROPERTY_STATUSES.reduce(
      (sum, st) => sum + (statusCounts[st] || 0),
      0,
    );

    return {
      ...(await plansService.buildPlanSnapshot(user, activeCount)),
      statusCounts,
    };
  },

  async getSellerAnalytics(user) {
    await plansService.assertSellerFeature(user, 'analyticsAccess', 'Seller analytics');
    await this.expireStaleListings();

    const listings = await Property.find({ owner: user.id }).sort({ createdAt: -1 });
    const propIds = listings.map((p) => p._id);

    const [shortlistRows, leadsByProp, unlockedMap] = await Promise.all([
      propIds.length
        ? Shortlist.aggregate([
            { $match: { property: { $in: propIds } } },
            { $group: { _id: '$property', count: { $sum: 1 } } },
          ])
        : [],
      leadsService.summarizeByProperties(propIds),
      paymentsService.getActiveUnlockedBuyerSet({
        targetType: UNLOCK_TARGET_TYPES.PROPERTY,
        targetIds: propIds.map(String),
      }),
    ]);

    const shortlistMap = new Map(shortlistRows.map((r) => [String(r._id), r.count]));
    const sponsored = isPremiumPlanActive(user.plan);

    let totalViews = 0;
    let totalShortlists = 0;
    let totalEnquiries = 0;
    let totalSiteVisits = 0;
    let totalUnlocks = 0;
    let activeListings = 0;

    const perListing = listings.map((p) => {
      const pid = String(p._id);
      const views = p.viewsCount || 0;
      const shortlists = shortlistMap.get(pid) || 0;
      const leadStats = leadsByProp.get(pid) || { enquiries: 0, siteVisits: 0 };
      const unlocks = unlockedMap.get(pid)?.size || 0;

      totalViews += views;
      totalShortlists += shortlists;
      totalEnquiries += leadStats.enquiries;
      totalSiteVisits += leadStats.siteVisits;
      totalUnlocks += unlocks;
      if (ACTIVE_PROPERTY_STATUSES.includes(p.status)) activeListings += 1;

      return {
        id: pid,
        title: p.title,
        city: p.city,
        locality: p.locality,
        status: p.status,
        isSponsored: sponsored && p.status === PROPERTY_STATUS.LIVE,
        views,
        shortlists,
        enquiries: leadStats.enquiries,
        siteVisits: leadStats.siteVisits,
        unlocks,
      };
    });

    return {
      totals: {
        totalListings: listings.length,
        activeListings,
        totalViews,
        totalShortlists,
        totalEnquiries,
        totalSiteVisits,
        totalUnlocks,
      },
      listings: perListing,
    };
  },

  async listByOwner(user, { status } = {}) {
    await this.expireStaleListings();
    const filter = { owner: user.id };
    if (status) filter.status = status;
    const docs = await populatePropertyQuery(Property.find(filter).sort({ updatedAt: -1 }));
    return docs.map((p) => serializeProperty(p, user));
  },

  // ---------- Shortlist ----------
  async addShortlist(user, propertyId) {
    const property = await populatePropertyQuery(Property.findById(propertyId));
    if (!property || !isPubliclyVisible(property)) {
      throw ApiError.notFound('Property not found');
    }
    await Shortlist.findOneAndUpdate(
      { user: user.id, property: property._id },
      { $setOnInsert: { user: user.id, property: property._id } },
      { upsert: true, returnDocument: 'after' },
    );
    return { shortlisted: true, propertyId: property.id };
  },

  async removeShortlist(user, propertyId) {
    await Shortlist.deleteOne({ user: user.id, property: propertyId });
    return { shortlisted: false, propertyId };
  },

  async listShortlist(user) {
    await this.expireStaleListings();
    const entries = await Shortlist.find({ user: user.id }).sort({ createdAt: -1 });
    const propIds = entries.map((e) => e.property);
    const props = await populatePropertyQuery(Property.find({ _id: { $in: propIds } }));
    const byId = new Map(props.filter(isPubliclyVisible).map((p) => [String(p._id), p]));
    return propIds
      .map((id) => byId.get(String(id)))
      .filter(Boolean)
      .map((p) => serializeProperty(p, null));
  },

  // ---------- Free Enquiry & Site Visit Request ----------
  async createLead(user, propertyId, body) {
    await this.expireStaleListings();
    const property = await populatePropertyQuery(Property.findById(propertyId));
    if (!property || !isPubliclyVisible(property)) {
      throw ApiError.notFound('Property not found or not accepting enquiries');
    }
    return leadsService.createForProperty({ buyer: user, property, input: body });
  },

  // ---------- Report Fake Listing ----------
  async createReport(user, propertyId, body = {}) {
    const errors = validateReportInput(body);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }
    const property = await Property.findById(propertyId);
    if (!property) throw ApiError.notFound('Property not found');
    if (String(property.owner) === user.id) {
      throw ApiError.badRequest('You cannot report your own listing');
    }

    const existingOpen = await PropertyReport.findOne({
      property: property._id,
      reporter: user.id,
      status: REPORT_STATUS.OPEN,
    });
    if (existingOpen) {
      throw ApiError.conflict('You already have an open report for this listing');
    }

    const report = await PropertyReport.create({
      property: property._id,
      reporter: user.id,
      reason: body.reason,
      details: String(body.details).trim(),
    });
    return report;
  },

  // ---------- Admin Moderation, Verification, Duplicates & Reports ----------
  async adminListQueue({ status = PROPERTY_STATUS.PENDING } = {}) {
    await this.expireStaleListings();
    const filter = status === 'all' ? {} : { status };
    const docs = await populatePropertyQuery(Property.find(filter).sort({ updatedAt: 1 }).limit(100));
    return docs.map((p) => serializeProperty(p, { id: 'admin', roles: [ROLES.ADMIN] }));
  },

  async adminDecide(id, admin, body = {}) {
    const errors = validateAdminDecision(body);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const property = await populatePropertyQuery(Property.findById(id));
    if (!property) throw ApiError.notFound('Property not found');

    const now = new Date();
    if (body.status === PROPERTY_STATUS.LIVE) {
      if (!property.sellerConsent?.accepted || property.isHiddenByConsent) {
        throw ApiError.badRequest(
          'Cannot approve listing without active seller contact-sharing consent',
        );
      }

      const wasInactive = !ACTIVE_PROPERTY_STATUSES.includes(property.status);
      const persistApproval = async () => {
        property.status = PROPERTY_STATUS.LIVE;
        property.rejectionReason = '';
        property.isReapproval = false;
        property.changedFields = [];
        property.reviewedBy = admin.id;
        property.reviewedAt = now;
        property.lastConfirmedAt = now;
        property.expiresAt = new Date(
          now.getTime() + env.reconfirmIntervalDays * 24 * 60 * 60 * 1000,
        );

        if (body.approveMedia !== false) {
          const mediaIds = [
            ...(property.photos || [])
              .filter((f) => f && f.moderationStatus !== MODERATION_STATUS.REJECTED)
              .map((f) => f._id ?? f),
            ...(property.brochure && property.brochure.moderationStatus !== MODERATION_STATUS.REJECTED
              ? [property.brochure._id ?? property.brochure]
              : []),
          ];
          await filesService.setModerationStatus(mediaIds, admin, MODERATION_STATUS.APPROVED);
        }

        await property.save();
      };

      if (wasInactive) {
        await plansService.withSellerActiveSlot(
          ownerIdOf(property),
          countSellerActiveListings,
          persistApproval,
        );
      } else {
        await persistApproval();
      }

      await notificationService.create({
        userId: ownerIdOf(property),
        type: 'listing_moderation',
        title: `Your listing "${property.title}" is now live`,
        body: `Please reconfirm your listing every ${env.reconfirmIntervalDays} days to keep it active.`,
        link: `/properties/${property.id}`,
      });

      if (property.owner?.email) {
        await emailService.sendTemplateEmailSafe({
          toEmail: property.owner.email,
          toName: property.owner.name,
          template: 'property_status',
          variables: {
            name: property.owner.name,
            subject: `Listing Approved & Published — ${property.title}`,
            heading: 'Your property listing is now live on UniiHub',
            message: `Your listing "${property.title}" has been approved and published. Remember to reconfirm it every ${env.reconfirmIntervalDays} days to keep it active.`,
            details: [
              { label: 'Listing Title', value: property.title },
              { label: 'Status', value: 'Live / Published' },
            ],
            ctaLabel: 'View Live Listing',
            ctaUrl: `/properties/${property.id}`,
          },
          dedupeKey: `prop:approved:${property.id}`,
          tags: ['property'],
        });
      }

      await notificationService.notifyMatchingUsersForLiveProperty(property);
    } else {
      property.status = PROPERTY_STATUS.REJECTED;
      property.rejectionReason = String(body.reason).trim();
      property.reviewedBy = admin.id;
      property.reviewedAt = now;
      await property.save();

      await notificationService.create({
        userId: ownerIdOf(property),
        type: 'listing_moderation',
        title: `Listing "${property.title}" needs changes`,
        body: property.rejectionReason,
        link: '/dashboard',
      });

      if (property.owner?.email) {
        await emailService.sendTemplateEmailSafe({
          toEmail: property.owner.email,
          toName: property.owner.name,
          template: 'property_status',
          variables: {
            name: property.owner.name,
            subject: `Listing Needs Changes — ${property.title}`,
            heading: 'Your property listing requires updates',
            message: `Your listing "${property.title}" could not be approved yet. Please review the admin feedback and resubmit.`,
            details: [
              { label: 'Listing Title', value: property.title },
              { label: 'Status', value: 'Rejected' },
              { label: 'Reason', value: property.rejectionReason },
            ],
            ctaLabel: 'Edit Listing',
            ctaUrl: `/properties/${property.id}`,
          },
          dedupeKey: `prop:rejected:${property.id}:${property.rejectionReason}`,
          tags: ['property'],
        });
      }
    }

    await auditService.record({
      actor: admin,
      action:
        body.status === PROPERTY_STATUS.LIVE ? 'property.approved' : 'property.rejected',
      targetType: 'Property',
      targetId: property.id,
      summary: `${body.status === PROPERTY_STATUS.LIVE ? 'Approved' : 'Rejected'} listing "${property.title}"`,
      metadata: { reason: property.rejectionReason },
    });

    const refreshed = await populatePropertyQuery(Property.findById(property._id));
    return serializeProperty(refreshed, admin);
  },

  async adminVerifyCheck(id, admin, { checkType, status, note = '' }) {
    if (!['documents', 'siteVisit'].includes(checkType)) {
      throw ApiError.badRequest('checkType must be "documents" or "siteVisit"');
    }
    const allowed = [VERIFICATION_STATUS.VERIFIED, VERIFICATION_STATUS.REJECTED];
    if (!allowed.includes(status)) {
      throw ApiError.badRequest(`status must be one of: ${allowed.join(', ')}`);
    }

    const property = await populatePropertyQuery(Property.findById(id));
    if (!property) throw ApiError.notFound('Property not found');

    property.verification[checkType] = {
      status,
      reviewedBy: admin.id,
      reviewedAt: new Date(),
      note: String(note || '').trim(),
    };
    await property.save();

    if (checkType === 'documents' && property.ownershipDocs?.length) {
      await filesService.setModerationStatus(
        property.ownershipDocs.map((f) => f._id ?? f),
        admin,
        status === VERIFICATION_STATUS.VERIFIED
          ? MODERATION_STATUS.APPROVED
          : MODERATION_STATUS.REJECTED,
        note,
      );
    }

    await auditService.record({
      actor: admin,
      action: `property.check_${checkType}_${status}`,
      targetType: 'Property',
      targetId: property.id,
      summary: `Marked ${checkType} check ${status} on "${property.title}"`,
      metadata: { note },
    });

    const refreshed = await populatePropertyQuery(Property.findById(property._id));
    return serializeProperty(refreshed, admin);
  },

  async adminListDuplicates() {
    const flagged = await populatePropertyQuery(
      Property.find({ duplicateFlagged: true }).sort({ createdAt: -1 }),
    );
    return flagged.map((p) => serializeProperty(p, { id: 'admin', roles: [ROLES.ADMIN] }));
  },

  async adminResolveDuplicate(id, admin, { action, reason = 'Duplicate listing' }) {
    if (!['clear', 'reject'].includes(action)) {
      throw ApiError.badRequest('action must be "clear" or "reject"');
    }
    const property = await populatePropertyQuery(Property.findById(id));
    if (!property) throw ApiError.notFound('Property not found');

    property.duplicateFlagged = false;
    property.duplicateClearedByAdmin = true;
    if (action === 'reject') {
      property.status = PROPERTY_STATUS.REJECTED;
      property.rejectionReason = String(reason).trim();
      property.reviewedBy = admin.id;
      property.reviewedAt = new Date();
    }
    await property.save();

    await auditService.record({
      actor: admin,
      action: `duplicate.${action}`,
      targetType: 'Property',
      targetId: property.id,
      summary: `${action === 'reject' ? 'Rejected' : 'Cleared'} duplicate flag on "${property.title}"`,
      metadata: { reason },
    });

    return serializeProperty(property, admin);
  },

  async adminListReports({ status = REPORT_STATUS.OPEN } = {}) {
    const filter = status === 'all' ? {} : { status };
    return PropertyReport.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('property', 'title city locality status owner')
      .populate('reporter', 'name email phone');
  },

  async adminResolveReport(reportId, admin, { status, note = '', rejectListing = false, blockSeller = false }) {
    const allowed = [REPORT_STATUS.RESOLVED, REPORT_STATUS.DISMISSED];
    if (!allowed.includes(status)) {
      throw ApiError.badRequest(`status must be one of: ${allowed.join(', ')}`);
    }

    const report = await PropertyReport.findById(reportId).populate('property');
    if (!report) throw ApiError.notFound('Report not found');

    report.status = status;
    report.resolvedBy = admin.id;
    report.resolvedAt = new Date();
    report.resolutionNote = String(note || '').trim();
    await report.save();

    if (rejectListing && report.property) {
      await Property.updateOne(
        { _id: report.property._id },
        {
          $set: {
            status: PROPERTY_STATUS.REJECTED,
            rejectionReason: note || 'Removed following verified listing report',
            reviewedBy: admin.id,
            reviewedAt: new Date(),
          },
        },
      );
    }

    if (blockSeller && report.property?.owner) {
      await usersService.setBlockedStatus(admin, String(report.property.owner), {
        isBlocked: true,
        reason: note || 'Blocked following verified fake-listing report',
      });
    }

    await auditService.record({
      actor: admin,
      action: `report.${status}`,
      targetType: 'PropertyReport',
      targetId: report.id,
      summary: `Marked listing report ${status}`,
      metadata: { rejectListing, blockSeller, note },
    });

    return report;
  },
};

paymentsService.registerTargetResolver(UNLOCK_TARGET_TYPES.PROPERTY, {
  async checkAvailability(propertyId, buyerUserId) {
    await propertyService.expireStaleListings();
    const property = await Property.findById(propertyId).populate('owner', OWNER_POPULATE);
    if (!property) {
      return { available: false, reason: 'Listing does not exist' };
    }
    if (ownerIdOf(property) === String(buyerUserId)) {
      return { available: false, reason: 'You cannot unlock your own listing' };
    }
    if (!property.owner || !property.owner.isActive || property.owner.isBlocked) {
      return { available: false, reason: 'Seller account is blocked or inactive' };
    }
    if (property.isHiddenByConsent || !property.sellerConsent?.accepted) {
      return { available: false, reason: 'Listing is hidden because seller consent is inactive' };
    }
    if (property.status !== PROPERTY_STATUS.LIVE) {
      return {
        available: false,
        reason: `Listing is not available for unlock (status: ${property.status})`,
      };
    }
    if (property.expiresAt && property.expiresAt.getTime() <= Date.now()) {
      return { available: false, reason: 'Listing has expired' };
    }
    return {
      available: true,
      sellerId: ownerIdOf(property),
      title: property.title,
    };
  },

  async onUnlocked({ targetId, buyerId, sellerId }) {
    const prop = await Property.findById(targetId).select('title');
    await leadsService.recordPaidUnlock({
      propertyId: targetId,
      propertyTitle: prop?.title || 'your property',
      buyerId,
      sellerId,
    });
  },
});
