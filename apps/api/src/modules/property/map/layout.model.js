import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  ALL_LAYOUT_STATUSES,
  ALL_MAPPING_WORKFLOW_STATUSES,
  CONSENT_TERMS_VERSION,
  DEFAULT_PLOT_HOLD_HOURS,
  LAYOUT_STATUS,
  MAPPING_WORKFLOW_STATUS,
  MAX_PLOTS_PER_LAYOUT,
} from '@uniihub/shared';

const plotLayoutSchema = new mongoose.Schema(
  {
    seller: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    linkedProperty: { type: mongoose.Schema.Types.ObjectId, ref: 'Property', default: null },
    requestCode: {
      type: String,
      unique: true,
      index: true,
      default: () => `MAP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    developerName: { type: String, trim: true, maxlength: 140, default: '' },
    description: { type: String, trim: true, maxlength: 4000, default: '' },
    city: { type: String, required: true, trim: true, index: true },
    locality: { type: String, required: true, trim: true, index: true },
    // Private until paid layout unlock (seller & admin always see)
    exactAddress: { type: String, trim: true, maxlength: 300, default: '' },
    coordinates: {
      lat: { type: Number, required: true },
      lng: { type: Number, required: true },
    },
    projectBoundary: {
      type: {
        type: String,
        enum: ['Polygon'],
      },
      coordinates: {
        type: [[[Number]]],
        default: undefined,
      },
    },
    commonAreas: {
      type: [
        {
          id: { type: String, required: true },
          type: { type: String, required: true },
          label: { type: String, trim: true, maxlength: 80, default: '' },
          geometryType: { type: String, enum: ['Polygon', 'LineString', 'Point'], required: true },
          coordinates: { type: mongoose.Schema.Types.Mixed, required: true },
        },
      ],
      default: [],
    },
    amenities: { type: [String], default: [] },
    totalAreaSqFt: { type: Number, default: null },
    estimatedPlots: { type: Number, required: true, min: 1, max: MAX_PLOTS_PER_LAYOUT },
    photos: [{ type: mongoose.Schema.Types.ObjectId, ref: 'FileAsset' }],
    brochure: { type: mongoose.Schema.Types.ObjectId, ref: 'FileAsset', default: null },
    ownershipDocs: [{ type: mongoose.Schema.Types.ObjectId, ref: 'FileAsset' }],
    isPrivateDraft: { type: Boolean, default: false, index: true },
    entitlementReserved: { type: Boolean, default: false },
    clientPreviewToken: { type: String, index: true, default: null },
    clientPreviewEnabled: { type: Boolean, default: false },
    duplicateFlagged: { type: Boolean, default: false, index: true },
    duplicateMatches: {
      type: [
        {
          kind: { type: String, default: 'layout' },
          refId: { type: String, default: '' },
          title: { type: String, default: '' },
          locality: { type: String, default: '' },
          distanceMeters: { type: Number, default: null },
        },
      ],
      default: [],
    },
    decisionHistory: {
      type: [
        {
          actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
          actorRole: { type: String, default: '' },
          action: { type: String, required: true },
          status: { type: String, default: '' },
          reason: { type: String, trim: true, maxlength: 800, default: '' },
          at: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    pendingRevision: {
      type: {
        status: {
          type: String,
          enum: ['draft', 'submitted', 'changes_requested', 'rejected'],
          default: 'draft',
        },
        note: { type: String, trim: true, maxlength: 800, default: '' },
        reviewNote: { type: String, trim: true, maxlength: 800, default: '' },
        title: { type: String, trim: true, maxlength: 140, default: '' },
        description: { type: String, trim: true, maxlength: 4000, default: '' },
        totalAreaSqFt: { type: Number, default: null },
        amenities: { type: [String], default: [] },
        projectBoundary: { type: mongoose.Schema.Types.Mixed, default: null },
        commonAreas: { type: [mongoose.Schema.Types.Mixed], default: [] },
        plots: { type: [mongoose.Schema.Types.Mixed], default: [] },
        submittedAt: { type: Date, default: null },
        reviewedAt: { type: Date, default: null },
        reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      },
      default: null,
    },
    status: {
      type: String,
      enum: ALL_LAYOUT_STATUSES,
      default: LAYOUT_STATUS.PENDING,
      index: true,
    },
    mappingStatus: {
      type: String,
      enum: ALL_MAPPING_WORKFLOW_STATUSES,
      default: MAPPING_WORKFLOW_STATUS.SUBMITTED,
      index: true,
    },
    adminReviewNote: { type: String, trim: true, maxlength: 800, default: '' },
    providerReviewNote: { type: String, trim: true, maxlength: 800, default: '' },
    mappingStartedAt: { type: Date, default: null },
    mappingCompletedAt: { type: Date, default: null },
    providerConfirmedAt: { type: Date, default: null },
    publishedAt: { type: Date, default: null },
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
