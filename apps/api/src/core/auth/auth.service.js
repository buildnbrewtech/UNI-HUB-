import bcrypt from 'bcryptjs';
import { OTP_PURPOSES, PUBLIC_REGISTRATION_ROLES } from '@uniihub/shared';
import { ApiError } from '../../utils/ApiError.js';
import { usersService } from '../users/user.service.js';
import { otpService } from './otp.service.js';
import { signToken } from './token.js';

const SALT_ROUNDS = 10;

export const authService = {
  async register({ name, email, phone, password, role, phoneVerificationToken }) {
    // Business rule: public registration can never create an admin.
    if (!PUBLIC_REGISTRATION_ROLES.includes(role)) {
      throw ApiError.badRequest('This role cannot be chosen during registration');
    }
    if (await usersService.existsByEmail(email)) {
      throw ApiError.conflict('An account with this email already exists');
    }

    const verifiedPhone = await otpService.consumeVerificationToken({
      phone,
      purpose: OTP_PURPOSES.REGISTER,
      verificationToken: phoneVerificationToken,
    });

    if (await usersService.existsByPhone(verifiedPhone)) {
      throw ApiError.conflict('An account with this mobile number already exists');
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const user = await usersService.create({
      name,
      email,
      phone: verifiedPhone,
      mobileVerified: true,
      passwordHash,
      roles: [role],
    });
    return { user, token: signToken(user) };
  },

  async login({ identifier, email, phone, password }) {
    const loginId = identifier ?? email ?? phone;
    const user = await usersService.findByIdentifierWithPassword(loginId);
    const valid = user && (await bcrypt.compare(password, user.passwordHash));
    if (!valid) throw ApiError.unauthorized('Invalid credentials');
    if (!user.isActive || user.isBlocked) {
      throw ApiError.forbidden(user.blockedReason || 'This account is disabled');
    }
    return { user, token: signToken(user) };
  },

  async resetPassword({ phone, verificationToken, newPassword }) {
    const verifiedPhone = await otpService.consumeVerificationToken({
      phone,
      purpose: OTP_PURPOSES.RESET_PASSWORD,
      verificationToken,
    });

    const user = await usersService.findByPhone(verifiedPhone);
    if (!user) throw ApiError.notFound('Account not found');
    if (!user.isActive || user.isBlocked) {
      throw ApiError.forbidden(user.blockedReason || 'This account is disabled');
    }

    const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await usersService.updatePassword(user.id, passwordHash);
    return { message: 'Password has been reset. You can now log in.' };
  },

  hashPassword(password) {
    return bcrypt.hash(password, SALT_ROUNDS);
  },
};
