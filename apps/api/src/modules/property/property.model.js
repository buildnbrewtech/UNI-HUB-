import mongoose from 'mongoose';
import { PROPERTY_STATUS, PROPERTY_TYPES, LISTING_TYPES } from '@uniihub/shared';

const propertySchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, required: true, trim: true, maxlength: 5000 },
    type: { type: String, enum: PROPERTY_TYPES, required: true },
    listingType: { type: String, enum: LISTING_TYPES, required: true },
    price: { type: Number, required: true, min: 0 },
    city: { type: String, required: true, trim: true, index: true },
    address: { type: String, required: true, trim: true },
    area: { type: Number, min: 0 }, // square feet
    bedrooms: { type: Number, min: 0 },
    // Public image URLs (Cloudinary upload will be added via core/files).
    images: [{ type: String, trim: true }],
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    status: {
      type: String,
      enum: Object.values(PROPERTY_STATUS),
      default: PROPERTY_STATUS.PENDING,
      index: true,
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
  },
  { timestamps: true },
);

propertySchema.set('toJSON', {
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const Property = mongoose.model('Property', propertySchema);
