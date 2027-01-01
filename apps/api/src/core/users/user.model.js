import mongoose from 'mongoose';
import {
  ALERT_FREQUENCIES,
  ALL_PLAN_TIERS,
  ALL_ROLES,
  ALL_VERIFICATION_STATUSES,
  CONTACT_WINDOWS,
  FURNISHING_PREFERENCES,
  OWNER_PROVIDER_MODES,
  OWNER_TIMELINES,
  PLAN_TIERS,
  PROPERTY_TYPES,
  ROLES,
  USER_INTENTS,
  VERIFICATION_STATUS,
} from '@uniihub/shared';

const userPreferencesSchema = new mongoose.Schema(
  {
    intent: { type: String, enum: USER_INTENTS, default: 'buy' },
    preferredCities: { type: [String], default: [] },
    preferredLocalities: { type: [String], default: [] },
    propertyTypes: { type: [{ type: String, enum: PROPERTY_TYPES }], default: [] },
    budgetMin: { type: Number, min: 0, default: null },
    budgetMax: { type: Number, min: 0, default: null },
    furnishing: { type: String, enum: FURNISHING_PREFERENCES, default: 'any' },
    alertFrequency: { type: String, enum: ALERT_FREQUENCIES, default: 'instant' },
  },
  { _id: false },
);

const ownerPreferencesSchema = new mongoose.Schema(
  {
    providerMode: { type: String, enum: OWNER_PROVIDER_MODES, default: 'both' },
    propertyTypes: { type: [{ type: String, enum: PROPERTY_TYPES }], default: [] },
    cities: { type: [String], default: [] },
    timeline: { type: String, enum: OWNER_TIMELINES, default: 'immediate' },
    preferredContactWindow: { type: String, enum: CONTACT_WINDOWS, default: 'anytime' },
  },
  { _id: false },
);

const brokerPreferencesSchema = new mongoose.Schema(
  {
    agencyName: { type: String, trim: true, maxlength: 120, default: '' },
    reraNumber: { type: String, trim: true, maxlength: 60, default: '' },
    operatingCities: { type: [String], default: [] },
    operatingLocalities: { type: [String], default: [] },
    specializations: { type: [{ type: String, enum: PROPERTY_TYPES }], default: [] },
    experienceYears: { type: Number, min: 0, max: 80, default: null },
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, unique: true, sparse: true, trim: true },
    mobileVerified: { type: Boolean, default: false },
    passwordHash: { type: String, required: true, select: false },
    roles: {
      type: [{ type: String, enum: ALL_ROLES }],
      default: [ROLES.USER],
      validate: (v) => Array.isArray(v) && v.length > 0,
    },
    city: { type: String, trim: true, maxlength: 80, default: '' },
    bio: { type: String, trim: true, maxlength: 500, default: '' },
    preferences: {
      user: { type: userPreferencesSchema, default: () => ({}) },
      owner: { type: ownerPreferencesSchema, default: () => ({}) },
      broker: { type: brokerPreferencesSchema, default: () => ({}) },
      completedAt: { type: Date, default: null },
    },
    identityVerification: {
      status: {
        type: String,
        enum: ALL_VERIFICATION_STATUSES,
        default: VERIFICATION_STATUS.NONE,
      },
      documentFile: { type: mongoose.Schema.Types.ObjectId, ref: 'FileAsset', default: null },
      submittedAt: { type: Date, default: null },
      reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      reviewedAt: { type: Date, default: null },
      note: { type: String, trim: true, maxlength: 300, default: '' },
    },
    plan: {
      tier: { type: String, enum: ALL_PLAN_TIERS, default: PLAN_TIERS.FREE },
      startedAt: { type: Date, default: null },
      expiresAt: { type: Date, default: null, index: true },
      assignedBy: {
        type: String,
        enum: ['system', 'admin', 'payment'],
        default: 'system',
      },
      note: { type: String, trim: true, maxlength: 300, default: '' },
    },
    // 1 layout request (max 100 plots) once per account lifetime
    layoutUsedAt: { type: Date, default: null },
    // Atomic per-seller mutex fields for simultaneous active-listing quota checks
    quotaLockUntil: { type: Date, default: null, select: false },
    quotaLockToken: { type: String, default: null, select: false },
    isActive: { type: Boolean, default: true },
    isBlocked: { type: Boolean, default: false },
    blockedReason: { type: String, trim: true, default: '' },
    blockedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

userSchema.set('toJSON', {
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    delete ret.passwordHash;
    delete ret.quotaLockUntil;
    delete ret.quotaLockToken;
    return ret;
  },
});

export const User = mongoose.model('User', userSchema);
