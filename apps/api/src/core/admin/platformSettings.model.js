import mongoose from 'mongoose';

const platformSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'default' },
    contactUnlockPriceInr: { type: Number, min: 0, default: 199 },
    gstRatePercent: { type: Number, min: 0, max: 100, default: 0 },
    plotHoldHours: { type: Number, min: 1, max: 168, default: 24 },
    reconfirmIntervalDays: { type: Number, min: 1, max: 90, default: 15 },
    notificationsEnabled: { type: Boolean, default: true },
    promotionDefaultDays: { type: Number, min: 1, max: 365, default: 14 },
    promotionDefaultPriceInr: { type: Number, min: 0, default: 499 },
    subscriptionTrialEnabled: { type: Boolean, default: false },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

platformSettingsSchema.set('toJSON', {
  transform: (_doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const PlatformSettings = mongoose.model('PlatformSettings', platformSettingsSchema);
