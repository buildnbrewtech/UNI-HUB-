import mongoose from 'mongoose';
import {
  CRM_LEAD_STAGES,
  CRM_VISIT_STATUSES,
  LEAD_KINDS,
  VISIT_SLOTS,
} from '@uniihub/shared';

const leadNoteSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 1000 },
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const leadActivitySchema = new mongoose.Schema(
  {
    type: { type: String, required: true, trim: true, maxlength: 60 },
    summary: { type: String, required: true, trim: true, maxlength: 500 },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const leadSchema = new mongoose.Schema(
  {
    property: { type: mongoose.Schema.Types.ObjectId, ref: 'Property', default: null, index: true },
    layout: { type: mongoose.Schema.Types.ObjectId, ref: 'PlotLayout', default: null, index: true },
    plot: { type: mongoose.Schema.Types.ObjectId, ref: 'Plot', default: null },
    plotNumber: { type: String, trim: true, default: '' },
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    seller: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    leadSource: { type: String, trim: true, maxlength: 40, default: 'platform_enquiry' },
    budget: { type: Number, default: null },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CrmCustomer',
      default: null,
      index: true,
    },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    kind: { type: String, enum: Object.values(LEAD_KINDS), default: LEAD_KINDS.ENQUIRY },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    preferredVisitDate: { type: Date, default: null },
    preferredVisitSlot: { type: String, enum: [...VISIT_SLOTS, ''], default: '' },
    visitStatus: {
      type: String,
      enum: CRM_VISIT_STATUSES,
      default: 'none',
    },
    sellerReply: { type: String, trim: true, maxlength: 1000, default: '' },
    repliedAt: { type: Date, default: null },
    stage: {
      type: String,
      enum: CRM_LEAD_STAGES,
      default: 'new',
      index: true,
    },
    customStage: { type: String, trim: true, maxlength: 60, default: '' },
    notes: [leadNoteSchema],
    activities: [leadActivitySchema],
  },
  { timestamps: true },
);

leadSchema.set('toJSON', {
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const Lead = mongoose.model('Lead', leadSchema);
