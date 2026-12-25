import mongoose from 'mongoose';
import {
  ALERT_FREQUENCIES,
  ALL_ROLES,
  CONTACT_WINDOWS,
  FURNISHING_PREFERENCES,
  OWNER_TIMELINES,
  PROPERTY_TYPES,
  ROLES,
  USER_INTENTS,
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
    return ret;
  },
});

export const User = mongoose.model('User', userSchema);
