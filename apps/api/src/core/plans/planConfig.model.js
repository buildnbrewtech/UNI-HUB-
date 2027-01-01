import mongoose from 'mongoose';

const planLimitsSchema = new mongoose.Schema(
  {
    maxActiveListings: { type: Number, min: 0, default: 5 },
    maxMonthlyLeads: { type: Number, min: 0, default: 25 },
    maxCustomers: { type: Number, min: 0, default: 20 },
    maxActiveReminders: { type: Number, min: 0, default: 15 },
    maxLifetimeLayouts: { type: Number, min: 0, default: 0 },
    maxPlotsPerLayout: { type: Number, min: 0, default: 100 },
    teamMemberLimit: { type: Number, min: 0, default: 1 },
  },
  { _id: false },
);

const planFeaturesSchema = new mongoose.Schema(
  {
    crmAccess: { type: Boolean, default: true },
    advancedCrm: { type: Boolean, default: false },
    analyticsAccess: { type: Boolean, default: false },
    advancedAnalytics: { type: Boolean, default: false },
    plotLayoutAccess: { type: Boolean, default: false },
    sponsoredPriority: { type: Boolean, default: false },
    teamManagement: { type: Boolean, default: false },
    advancedReporting: { type: Boolean, default: false },
  },
  { _id: false },
);

const planConfigSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 400, default: '' },
    monthlyPriceInr: { type: Number, min: 0, default: 0 },
    annualPriceInr: { type: Number, min: 0, default: 0 },
    trialDays: { type: Number, min: 0, max: 90, default: 0 },
    billingPeriod: {
      type: String,
      enum: ['free', 'monthly', 'annual', 'one_time'],
      default: 'monthly',
    },
    durationDays: { type: Number, min: 0, default: 30 },
    isActive: { type: Boolean, default: true, index: true },
    isArchived: { type: Boolean, default: false, index: true },
    isSystemDefault: { type: Boolean, default: false },
    limits: { type: planLimitsSchema, default: () => ({}) },
    features: { type: planFeaturesSchema, default: () => ({}) },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

planConfigSchema.set('toJSON', {
  transform: (_doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const PlanConfig = mongoose.model('PlanConfig', planConfigSchema);
