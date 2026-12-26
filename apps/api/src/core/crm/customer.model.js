import mongoose from 'mongoose';

const noteSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 1000 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const interactionSchema = new mongoose.Schema(
  {
    type: { type: String, required: true, trim: true, maxlength: 60 },
    summary: { type: String, required: true, trim: true, maxlength: 500 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true },
);

const crmCustomerSchema = new mongoose.Schema(
  {
    seller: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    buyer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    source: {
      type: String,
      enum: ['platform_enquiry', 'manual'],
      default: 'platform_enquiry',
    },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    phone: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, lowercase: true, default: '' },
    preferredCity: { type: String, trim: true, default: '' },
    budgetMax: { type: Number, default: null },
    linkedProperties: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Property' }],
    linkedLayouts: [{ type: mongoose.Schema.Types.ObjectId, ref: 'PlotLayout' }],
    notes: [noteSchema],
    interactions: [interactionSchema],
  },
  { timestamps: true },
);

// Prevent duplicate customer records per seller for the same platform buyer or phone number.
crmCustomerSchema.index(
  { seller: 1, buyer: 1 },
  { unique: true, partialFilterExpression: { buyer: { $type: 'objectId' } } },
);
crmCustomerSchema.index(
  { seller: 1, phone: 1 },
  { unique: true, partialFilterExpression: { phone: { $gt: '' } } },
);

crmCustomerSchema.set('toJSON', {
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const CrmCustomer = mongoose.model('CrmCustomer', crmCustomerSchema);
