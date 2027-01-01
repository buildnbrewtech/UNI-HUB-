import crypto from 'node:crypto';
import { OTP_PURPOSES, normalizePhone } from '@uniihub/shared';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { emailService, smsService } from '../notifications/index.js';
import { usersService } from '../users/user.service.js';
import { OtpVerification } from './otp.model.js';

function hmacHash(value) {
  return crypto.createHmac('sha256', env.jwtSecret).update(String(value)).digest('hex');
}

function hashesMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

export const otpService = {
  async sendOtp({ phone: rawPhone, email: rawEmail, purpose, actorUserId }) {
    const phone = normalizePhone(rawPhone);
    if (!phone) throw ApiError.badRequest('Enter a valid 10-digit mobile number');

    let targetUser = null;
    if (purpose === OTP_PURPOSES.REGISTER) {
      if (await usersService.existsByPhone(phone)) {
        throw ApiError.conflict('An account with this mobile number already exists');
      }
    } else if (purpose === OTP_PURPOSES.CHANGE_PHONE) {
      const existing = await usersService.findByPhone(phone);
      if (existing && existing.id !== actorUserId) {
        throw ApiError.conflict('This mobile number is already linked to another account');
      }
      targetUser = actorUserId ? await usersService.findById(actorUserId) : null;
    } else if (purpose === OTP_PURPOSES.RESET_PASSWORD) {
      const existing = await usersService.findByPhone(phone);
      if (!existing) {
        throw ApiError.notFound('No account found with this mobile number');
      }
      if (!existing.isActive || existing.isBlocked) {
        throw ApiError.forbidden('This account has been blocked or disabled');
      }
      targetUser = existing;
    }

    const now = Date.now();
    const current = await OtpVerification.findOne({ phone, purpose });
    const isResend = Boolean(current);
    if (current && current.lastSentAt) {
      const elapsedSec = (now - current.lastSentAt.getTime()) / 1000;
      if (elapsedSec < env.otpResendCooldownSeconds) {
        const waitSec = Math.ceil(env.otpResendCooldownSeconds - elapsedSec);
        throw ApiError.tooManyRequests(`Please wait ${waitSec}s before requesting another OTP`);
      }
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const expiresAt = new Date(now + env.otpTtlSeconds * 1000);

    await OtpVerification.findOneAndUpdate(
      { phone, purpose },
      {
        $set: {
          otpHash: hmacHash(`${phone}:${purpose}:${otp}`),
          attempts: 0,
          lastSentAt: new Date(now),
          expiresAt,
        },
        $unset: { verifiedAt: 1, tokenHash: 1 },
      },
      { upsert: true, returnDocument: 'after' },
    );

    const smsResult = await smsService.sendOtp({ phone, otp, purpose });
    let emailResult = { delivered: false, skipped: true };

    const recipientEmail = rawEmail || targetUser?.email || '';
    if (recipientEmail) {
      const purposeLabels = {
        [OTP_PURPOSES.REGISTER]: 'account registration',
        [OTP_PURPOSES.RESET_PASSWORD]: 'password reset',
        [OTP_PURPOSES.CHANGE_PHONE]: 'mobile number change',
        login: 'account login',
      };
      emailResult = await emailService.sendTemplateEmailSafe({
        toEmail: recipientEmail,
        toName: targetUser?.name || '',
        template: 'auth_otp',
        variables: {
          name: targetUser?.name || 'User',
          otp,
          purpose,
          purposeLabel: purposeLabels[purpose] || 'account verification',
          expiresInSeconds: env.otpTtlSeconds,
          isResend,
        },
        dedupeKey: `otp:${purpose}:${recipientEmail}:${otp}`,
        tags: ['auth-otp'],
      });
    }

    if (env.isProduction && !smsResult?.delivered && !emailResult?.delivered) {
      throw new ApiError(
        503,
        'OTP delivery is unavailable. Please provide a valid email address or try again later.',
      );
    }

    return {
      phone,
      purpose,
      expiresInSeconds: env.otpTtlSeconds,
      channels: {
        sms: Boolean(smsResult?.delivered),
        email: Boolean(emailResult?.delivered),
      },
      ...(env.otpDevEcho && { devOtp: otp }),
    };
  },

  async verifyOtp({ phone: rawPhone, purpose, otp }) {
    const phone = normalizePhone(rawPhone);
    const record = await OtpVerification.findOne({ phone, purpose });

    if (!record || record.expiresAt.getTime() <= Date.now() || record.verifiedAt) {
      throw ApiError.badRequest('OTP has expired or was not requested');
    }

    if (record.attempts >= env.otpMaxAttempts) {
      await record.deleteOne();
      throw ApiError.tooManyRequests('Too many incorrect OTP attempts. Request a new OTP');
    }

    const expectedHash = hmacHash(`${phone}:${purpose}:${String(otp).trim()}`);
    if (!hashesMatch(record.otpHash, expectedHash)) {
      record.attempts += 1;
      if (record.attempts >= env.otpMaxAttempts) {
        await record.deleteOne();
        throw ApiError.tooManyRequests('Too many incorrect OTP attempts. Request a new OTP');
      }
      await record.save();
      throw ApiError.badRequest('Incorrect OTP', { otp: 'Incorrect OTP code' });
    }

    const verificationToken = crypto.randomBytes(32).toString('hex');
    record.verifiedAt = new Date();
    record.tokenHash = hmacHash(`${phone}:${purpose}:${verificationToken}`);
    // Allow 15 minutes to submit the registration or password reset form.
    record.expiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await record.save();

    return { phone, purpose, verificationToken };
  },

  async consumeVerificationToken({ phone: rawPhone, purpose, verificationToken }) {
    const phone = normalizePhone(rawPhone);
    if (!phone || !verificationToken) {
      throw ApiError.badRequest('Mobile OTP verification is required');
    }

    const record = await OtpVerification.findOne({ phone, purpose });
    const expected = hmacHash(`${phone}:${purpose}:${verificationToken}`);

    if (
      !record ||
      !record.verifiedAt ||
      !record.tokenHash ||
      record.expiresAt.getTime() <= Date.now() ||
      !hashesMatch(record.tokenHash, expected)
    ) {
      throw ApiError.badRequest('Mobile OTP verification is invalid or expired. Verify again');
    }

    await record.deleteOne();
    return phone;
  },
};
