import mongoose from 'mongoose';

export const PAYMENT_REMINDER_STATUSES = [
  'pending',
  'reminder_sent',
  'partially_paid',
  'paid',
  'overdue',
];

const crmPaymentReminderSchema = new mongoose.Schema(
  {
    seller: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'CrmCustomer', default: null },
    customerName: { type: String, required: true, trim: true, maxlength: 120 },
    purpose: { type: String, required: true, trim: true, maxlength: 160 },
    expectedAmount: { type: Number, required: true, min: 1 },
    dueDate: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: PAYMENT_REMINDER_STATUSES,
      default: 'pending',
      index: true,
    },
    note: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { timestamps: true },
);

crmPaymentReminderSchema.set('toJSON', {
  transform: (_doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const CrmPaymentReminder = mongoose.model('CrmPaymentReminder', crmPaymentReminderSchema);
