import mongoose from 'mongoose';
import { ALL_OTP_PURPOSES } from '@uniihub/shared';

const otpVerificationSchema = new mongoose.Schema(
  {
    phone: { type: String, required: true },
    purpose: { type: String, enum: ALL_OTP_PURPOSES, required: true },
    otpHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    lastSentAt: { type: Date, required: true },
    verifiedAt: { type: Date },
    tokenHash: { type: String },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true },
);

otpVerificationSchema.index({ phone: 1, purpose: 1 }, { unique: true });

export const OtpVerification = mongoose.model('OtpVerification', otpVerificationSchema);
