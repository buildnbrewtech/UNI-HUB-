import mongoose from 'mongoose';

const serviceRegistrySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 400, default: '' },
    status: {
      type: String,
      enum: ['active', 'inactive', 'planned'],
      default: 'planned',
      index: true,
    },
    isVisible: { type: Boolean, default: false },
    providerTypes: { type: [String], default: [] },
    verificationRequired: { type: Boolean, default: true },
    assignedAdmins: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], default: [] },
    settings: { type: mongoose.Schema.Types.Mixed, default: {} },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

serviceRegistrySchema.set('toJSON', {
  transform: (_doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const ServiceRegistry = mongoose.model('ServiceRegistry', serviceRegistrySchema);
