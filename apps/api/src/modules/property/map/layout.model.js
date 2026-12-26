import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  ALL_LAYOUT_STATUSES,
  CONSENT_TERMS_VERSION,
  DEFAULT_PLOT_HOLD_HOURS,
  LAYOUT_STATUS,
  MAX_PLOTS_PER_LAYOUT,
} from '@uniihub/shared';

const plotLayoutSchema = new mongoose.Schema(
  {
    seller: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, required: true, trim: true, maxlength: 4000 },
    city: { type: String, required: true, trim: true, index: true },
    locality: { type: String, required: true, trim: true, index: true },
    // Private until paid layout unlock (seller & admin always see)
    exactAddress: { type: String, required: true, trim: true, maxlength: 300 },
    coordinates: {
      lat: { type: Number, required: true },
      lng: { type: Number, required: true },
    },
    totalAreaSqFt: { type: Number, default: null },
    estimatedPlots: { type: Number, required: true, min: 1, max: MAX_PLOTS_PER_LAYOUT },
    brochure: { type: mongoose.Schema.Types.ObjectId, ref: 'FileAsset', default: null },
    ownershipDocs: [{ type: mongoose.Schema.Types.ObjectId, ref: 'FileAsset' }],
    status: {
      type: String,
      enum: ALL_LAYOUT_STATUSES,
      default: LAYOUT_STATUS.PENDING,
      index: true,
    },
    rejectionReason: { type: String, trim: true, maxlength: 500, default: '' },
    shareSlug: {
      type: String,
      unique: true,
      index: true,
      default: () => crypto.randomBytes(5).toString('hex'),
    },
    holdHours: {
      type: Number,
      default: DEFAULT_PLOT_HOLD_HOURS,
      min: 1,
      max: 168,
    },
    sellerConsent: {
      accepted: { type: Boolean, default: false },
      acceptedAt: { type: Date, default: null },
      termsVersion: { type: String, default: CONSENT_TERMS_VERSION },
      withdrawnAt: { type: Date, default: null },
    },
    isHiddenByConsent: { type: Boolean, default: false, index: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

plotLayoutSchema.set('toJSON', {
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const PlotLayout = mongoose.model('PlotLayout', plotLayoutSchema);
