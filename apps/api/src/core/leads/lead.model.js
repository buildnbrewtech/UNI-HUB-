import mongoose from 'mongoose';
import { LEAD_KINDS, VISIT_SLOTS } from '@uniihub/shared';

const leadSchema = new mongoose.Schema(
  {
    property: { type: mongoose.Schema.Types.ObjectId, ref: 'Property', required: true, index: true },
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    seller: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: Object.values(LEAD_KINDS), default: LEAD_KINDS.ENQUIRY },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    preferredVisitDate: { type: Date, default: null },
    preferredVisitSlot: { type: String, enum: [...VISIT_SLOTS, ''], default: '' },
    visitStatus: {
      type: String,
      enum: ['none', 'requested', 'confirmed', 'rescheduled', 'declined', 'completed'],
      default: 'none',
    },
    sellerReply: { type: String, trim: true, maxlength: 1000, default: '' },
    repliedAt: { type: Date, default: null },
    stage: {
      type: String,
      enum: [
        'new',
        'contacted',
        'site_visit_scheduled',
        'site_visit_done',
        'negotiation',
        'converted',
        'lost',
      ],
      default: 'new',
    },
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
