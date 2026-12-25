import mongoose from 'mongoose';
import {
  ALL_PAYMENT_PURPOSES,
  ALL_UNLOCK_TARGET_TYPES,
  PAYMENT_ORDER_STATUS,
  REFUND_STATUS,
} from '@uniihub/shared';

const paymentOrderSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    seller: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    purpose: { type: String, enum: ALL_PAYMENT_PURPOSES, required: true, index: true },
    targetType: { type: String, enum: [...ALL_UNLOCK_TARGET_TYPES, ''], default: '' },
    targetId: { type: String, default: '', index: true },
    targetTitle: { type: String, trim: true, maxlength: 200, default: '' },

    currency: { type: String, default: 'INR' },
    basePaise: { type: Number, required: true, min: 0 },
    gstRatePercent: { type: Number, required: true, min: 0, max: 100 },
    gstPaise: { type: Number, required: true, min: 0 },
    totalPaise: { type: Number, required: true, min: 1 },

    buyerConsent: {
      accepted: { type: Boolean, default: false },
      acceptedAt: { type: Date, default: null },
      termsVersion: { type: String, default: '' },
    },

    razorpayOrderId: { type: String, required: true, unique: true, index: true },
    razorpayPaymentId: { type: String, default: '', index: true },
    providerMode: { type: String, enum: ['razorpay', 'dev_simulator'], default: 'razorpay' },

    status: {
      type: String,
      enum: Object.values(PAYMENT_ORDER_STATUS),
      default: PAYMENT_ORDER_STATUS.CREATED,
      index: true,
    },
    fulfillmentStatus: {
      type: String,
      enum: ['pending', 'processing', 'fulfilled', 'refund_flagged', 'revoked'],
      default: 'pending',
      index: true,
    },
    refundStatus: {
      type: String,
      enum: Object.values(REFUND_STATUS),
      default: REFUND_STATUS.NONE,
      index: true,
    },
    refundReason: { type: String, trim: true, maxlength: 500, default: '' },
    refundedPaise: { type: Number, default: 0, min: 0 },
    razorpayRefundId: { type: String, default: '' },
    refundedAt: { type: Date, default: null },

    receiptNumber: { type: String, default: '', index: true },
    paidAt: { type: Date, default: null },
    grantedPlanDays: { type: Number, default: 0 },
    processedWebhookEvents: { type: [String], default: [], select: false },
  },
  { timestamps: true },
);

paymentOrderSchema.set('toJSON', {
  transform: (doc, ret) => {
    ret.id = ret._id.toString();
    ret.baseInr = ret.basePaise / 100;
    ret.gstInr = ret.gstPaise / 100;
    ret.totalInr = ret.totalPaise / 100;
    ret.refundedInr = (ret.refundedPaise || 0) / 100;
    delete ret._id;
    delete ret.__v;
    delete ret.processedWebhookEvents;
    return ret;
  },
});

export const PaymentOrder = mongoose.model('PaymentOrder', paymentOrderSchema);
