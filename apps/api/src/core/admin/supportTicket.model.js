import mongoose from 'mongoose';

const ticketNoteSchema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    authorEmail: { type: String, default: '' },
    note: { type: String, required: true, trim: true, maxlength: 1000 },
    createdAt: { type: Date, default: () => new Date() },
  },
  { _id: false },
);

const supportTicketSchema = new mongoose.Schema(
  {
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    reporterRole: { type: String, default: 'user' },
    category: {
      type: String,
      enum: ['user_complaint', 'broker_complaint', 'listing_report', 'payment_issue', 'other'],
      default: 'user_complaint',
      index: true,
    },
    subject: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    relatedProperty: { type: mongoose.Schema.Types.ObjectId, ref: 'Property', default: null },
    priority: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
    status: {
      type: String,
      enum: ['open', 'in_progress', 'resolved', 'closed'],
      default: 'open',
      index: true,
    },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    internalNotes: { type: [ticketNoteSchema], default: [] },
    resolutionSummary: { type: String, trim: true, maxlength: 1000, default: '' },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

supportTicketSchema.set('toJSON', {
  transform: (_doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const SupportTicket = mongoose.model('SupportTicket', supportTicketSchema);
