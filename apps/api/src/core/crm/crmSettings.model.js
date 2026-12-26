import mongoose from 'mongoose';

const crmSettingsSchema = new mongoose.Schema(
  {
    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    customStages: [{ type: String, trim: true, maxlength: 60 }],
  },
  { timestamps: true },
);

crmSettingsSchema.set('toJSON', {
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const CrmSettings = mongoose.model('CrmSettings', crmSettingsSchema);
