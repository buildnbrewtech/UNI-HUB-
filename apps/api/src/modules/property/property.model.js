import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  ALL_PROPERTY_STATUSES,
  ALL_VERIFICATION_STATUSES,
  FACING_DIRECTIONS,
  FURNISHING_TYPES,
  LISTING_TYPES,
  PROPERTY_STATUS,
  PROPERTY_TYPES,
  ROLES,
  VERIFICATION_STATUS,
} from '@uniihub/shared';

function generateShareSlug() {
  return `p-${crypto.randomBytes(6).toString('hex')}`;
}

const verificationCheckSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ALL_VERIFICATION_STATUSES,
      default: VERIFICATION_STATUS.NONE,
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    note: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { _id: false },
);

const propertySchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, trim: true, maxlength: 5000, default: '' },
    type: { type: String, enum: PROPERTY_TYPES, default: PROPERTY_TYPES[0] },
    listingType: { type: String, enum: LISTING_TYPES, default: LISTING_TYPES[0] },
    price: { type: Number, min: 0, default: 0 },
    deposit: { type: Number, min: 0, default: null },
    furnishing: { type: String, enum: [...FURNISHING_TYPES, ''], default: '' },
    availableFrom: { type: Date, default: null },
    city: { type: String, trim: true, maxlength: 80, default: '', index: true },
    locality: { type: String, trim: true, maxlength: 120, default: '', index: true },
    // Protected fields — never included in public responses
    exactAddress: { type: String, trim: true, maxlength: 300, default: '' },
    coordinates: {
      lat: { type: Number, min: -90, max: 90, default: null },
      lng: { type: Number, min: -180, max: 180, default: null },
    },
    area: { type: Number, min: 0, default: null },
    bedrooms: { type: Number, min: 0, default: null },
    bathrooms: { type: Number, min: 0, default: null },
    facing: { type: String, enum: [...FACING_DIRECTIONS, ''], default: '' },
    amenities: { type: [String], default: [] },
    highlights: { type: [String], default: [] },

    // Cloudinary-backed moderated assets (public only when moderationStatus === 'approved')
    photos: [{ type: mongoose.Schema.Types.ObjectId, ref: 'FileAsset' }],
    brochure: { type: mongoose.Schema.Types.ObjectId, ref: 'FileAsset', default: null },
    // Private storage documents (accessible only via short-lived signed links to owner & admin)
    ownershipDocs: [{ type: mongoose.Schema.Types.ObjectId, ref: 'FileAsset' }],

    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    listedByRole: {
      type: String,
      enum: [ROLES.OWNER, ROLES.BROKER],
      default: ROLES.OWNER,
    },
    status: {
      type: String,
      enum: ALL_PROPERTY_STATUSES,
      default: PROPERTY_STATUS.DRAFT,
      index: true,
    },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: '' },
    isReapproval: { type: Boolean, default: false },
    changedFields: { type: [String], default: [] },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },

    // 15-day reconfirmation lifecycle
    lastConfirmedAt: { type: Date, default: null },
    expiresAt: { type: Date, default: null, index: true },

    // One-time seller contact-sharing consent recorded at submission
    sellerConsent: {
      accepted: { type: Boolean, default: false },
      acceptedAt: { type: Date, default: null },
      termsVersion: { type: String, default: '' },
      withdrawnAt: { type: Date, default: null },
    },
    isHiddenByConsent: { type: Boolean, default: false, index: true },

    verification: {
      documents: { type: verificationCheckSchema, default: () => ({}) },
      siteVisit: { type: verificationCheckSchema, default: () => ({}) },
    },

    shareSlug: {
      type: String,
      unique: true,
      index: true,
      default: generateShareSlug,
    },
    duplicateFingerprint: { type: String, default: '', index: true },
    duplicateFlagged: { type: Boolean, default: false, index: true },
    duplicateClearedByAdmin: { type: Boolean, default: false },
    viewsCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

propertySchema.set('toJSON', {
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const Property = mongoose.model('Property', propertySchema);
