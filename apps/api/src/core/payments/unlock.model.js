import mongoose from 'mongoose';
import { ALL_UNLOCK_TARGET_TYPES } from '@uniihub/shared';

const contactUnlockSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    seller: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    targetType: { type: String, enum: ALL_UNLOCK_TARGET_TYPES, required: true },
    targetId: { type: String, required: true, index: true },
    paymentOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PaymentOrder',
      required: true,
      unique: true,
    },
    status: {
      type: String,
      enum: ['active', 'revoked'],
      default: 'active',
      index: true,
    },
    buyerConsent: {
      accepted: { type: Boolean, required: true },
      acceptedAt: { type: Date, required: true },
      termsVersion: { type: String, required: true },
    },
    unlockedAt: { type: Date, default: Date.now },
    revokedAt: { type: Date, default: null },
    revokeReason: { type: String, trim: true, maxlength: 300, default: '' },
  },
  { timestamps: true },
);

// Guarantees at most one active unlock per (buyer, targetType, targetId).
contactUnlockSchema.index(
  { user: 1, targetType: 1, targetId: 1 },
  { unique: true, partialFilterExpression: { status: 'active' } },
);

contactUnlockSchema.set('toJSON', {
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export const ContactUnlock = mongoose.model('ContactUnlock', contactUnlockSchema);
