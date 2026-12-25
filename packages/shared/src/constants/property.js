export const PROPERTY_STATUS = Object.freeze({
  DRAFT: 'draft',
  PENDING: 'pending',
  LIVE: 'live',
  ON_HOLD: 'on_hold',
  SOLD: 'sold',
  RENTED: 'rented',
  REJECTED: 'rejected',
  EXPIRED: 'expired',
});

export const ALL_PROPERTY_STATUSES = Object.values(PROPERTY_STATUS);

// Active listings count toward plan quotas (Phase 3).
export const ACTIVE_PROPERTY_STATUSES = [
  PROPERTY_STATUS.PENDING,
  PROPERTY_STATUS.LIVE,
  PROPERTY_STATUS.ON_HOLD,
];

export const PROPERTY_TYPES = ['apartment', 'house', 'villa', 'plot', 'commercial'];
export const LISTING_TYPES = ['sale', 'rent'];
export const FURNISHING_TYPES = ['unfurnished', 'semi_furnished', 'fully_furnished'];
export const FACING_DIRECTIONS = [
  'north',
  'north_east',
  'east',
  'south_east',
  'south',
  'south_west',
  'west',
  'north_west',
];

export const CONSENT_TERMS_VERSION = '2026-12-v1';
export const RECONFIRM_INTERVAL_DAYS = 15;
export const MAX_COMPARE_PROPERTIES = 4;

export const VERIFICATION_STATUS = Object.freeze({
  NONE: 'none',
  PENDING: 'pending',
  VERIFIED: 'verified',
  REJECTED: 'rejected',
});

export const ALL_VERIFICATION_STATUSES = Object.values(VERIFICATION_STATUS);

export const MODERATION_STATUS = Object.freeze({
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
});

export const FILE_CATEGORIES = Object.freeze({
  PHOTO: 'photo',
  BROCHURE: 'brochure',
  IDENTITY_DOC: 'identity_doc',
  OWNERSHIP_DOC: 'ownership_doc',
});

export const ALL_FILE_CATEGORIES = Object.values(FILE_CATEGORIES);

export const LEAD_KINDS = Object.freeze({
  ENQUIRY: 'enquiry',
  SITE_VISIT: 'site_visit',
});

export const VISIT_SLOTS = ['morning', 'afternoon', 'evening'];

export const REPORT_REASONS = [
  'fake_listing',
  'duplicate',
  'wrong_details',
  'already_sold_or_rented',
  'scam_or_fraud',
];

export const REPORT_STATUS = Object.freeze({
  OPEN: 'open',
  RESOLVED: 'resolved',
  DISMISSED: 'dismissed',
});

// Material fields whose modification on a live listing triggers admin re-approval.
export const IMPORTANT_EDIT_FIELDS = [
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
  'coordinates',
  'area',
  'bedrooms',
  'bathrooms',
  'facing',
  'photoIds',
  'brochureId',
  'ownershipDocIds',
];
