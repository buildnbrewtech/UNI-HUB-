import mongoose from 'mongoose';
import { CRM_REMINDER_STATUSES } from '@uniihub/shared';

const crmReminderSchema = new mongoose.Schema(
  {
    seller: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', default: null, index: true },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CrmCustomer',
      default: null,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    dueAt: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: [CRM_REMINDER_STATUSES.PENDING, CRM_REMINDER_STATUSES.COMPLETED],
      default: CRM_REMINDER_STATUSES.PENDING,
      index: true,
    },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

crmReminderSchema.set('toJSON', {
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const CrmReminder = mongoose.model('CrmReminder', crmReminderSchema);
