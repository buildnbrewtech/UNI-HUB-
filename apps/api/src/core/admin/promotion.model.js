import mongoose from 'mongoose';

const promotionCampaignSchema = new mongoose.Schema(
  {
    kind: {
      type: String,
      enum: ['featured_property', 'sponsored_listing', 'featured_broker', 'featured_project'],
      required: true,
      index: true,
    },
    targetType: {
      type: String,
      enum: ['property', 'user', 'layout'],
      required: true,
    },
    targetId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    priceInr: { type: Number, min: 0, default: 0 },
    durationDays: { type: Number, min: 1, max: 365, default: 30 },
    startsAt: { type: Date, default: () => new Date() },
    endsAt: { type: Date, required: true, index: true },
    isActive: { type: Boolean, default: true, index: true },
    impressions: { type: Number, min: 0, default: 0 },
    clicks: { type: Number, min: 0, default: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

promotionCampaignSchema.set('toJSON', {
  transform: (_doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const PromotionCampaign = mongoose.model('PromotionCampaign', promotionCampaignSchema);
