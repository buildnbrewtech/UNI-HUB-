import bcrypt from 'bcryptjs';
import { ACCOUNT_PERSONAS, OTP_PURPOSES, PUBLIC_REGISTRATION_ROLES, ROLES } from '@uniihub/shared';
import { ApiError } from '../../utils/ApiError.js';
import { emailService } from '../notifications/index.js';
import { usersService } from '../users/user.service.js';
import { otpService } from './otp.service.js';
import { signToken } from './token.js';

const SALT_ROUNDS = 10;

export const authService = {
  async register({ name, email, phone, password, role, persona, phoneVerificationToken }) {
    // Business rule: public registration can never create an admin.
    if (!PUBLIC_REGISTRATION_ROLES.includes(role)) {
      throw ApiError.badRequest('This role cannot be chosen during registration');
    }

    const personaPreferences = {};
    if (persona) {
      if (persona === ACCOUNT_PERSONAS.BUYER || persona === ACCOUNT_PERSONAS.TENANT) {
        if (role !== ROLES.USER) {
          throw ApiError.badRequest('Buyer and Tenant accounts must use the customer role');
        }
        personaPreferences.user = {
          intent: persona === ACCOUNT_PERSONAS.TENANT ? 'rent' : 'buy',
        };
      } else if (persona === ACCOUNT_PERSONAS.OWNER || persona === ACCOUNT_PERSONAS.LANDLORD) {
        if (role !== ROLES.OWNER) {
          throw ApiError.badRequest('Owner and Landlord accounts must use the owner role');
        }
        personaPreferences.owner = {
          providerMode: persona === ACCOUNT_PERSONAS.LANDLORD ? 'rent' : 'sale',
        };
      } else if (persona === ACCOUNT_PERSONAS.BROKER) {
        if (role !== ROLES.BROKER) {
          throw ApiError.badRequest('Broker accounts must use the broker role');
        }
      } else {
        throw ApiError.badRequest('Invalid account type');
      }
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
      ...(Object.keys(personaPreferences).length > 0 && { preferences: personaPreferences }),
    });

    await emailService.sendTemplateEmailSafe({
      toEmail: user.email,
      toName: user.name,
      template: 'auth_verified_security',
      variables: {
        name: user.name,
        subject: 'Welcome to UniiHub — Account Created',
        heading: 'Your UniiHub account is ready',
        message:
          'Your account has been registered and your email address is saved for important property, verification, and payment updates.',
        details: [
          { label: 'Account Role', value: role },
          { label: 'Email', value: user.email },
        ],
        ctaLabel: 'Go to Dashboard',
        ctaUrl: '/dashboard',
      },
      dedupeKey: `auth:welcome:${user.id}`,
      tags: ['auth-welcome'],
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

    await emailService.sendTemplateEmailSafe({
      toEmail: user.email,
      toName: user.name,
      template: 'auth_verified_security',
      variables: {
        name: user.name,
        subject: 'New Sign-In to Your UniiHub Account',
        heading: 'New Sign-In Detected',
        message:
          'Your UniiHub account was just signed in to. If this was you, no action is needed.',
        ctaLabel: 'Review Account',
        ctaUrl: '/dashboard/profile',
      },
      dedupeKey: `auth:login:${user.id}:${Math.floor(Date.now() / 300000)}`,
      tags: ['auth-security'],
    });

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

    await emailService.sendTemplateEmailSafe({
      toEmail: user.email,
      toName: user.name,
      template: 'auth_verified_security',
      variables: {
        name: user.name,
        subject: 'Your UniiHub Password Was Reset',
        heading: 'Password Reset Successful',
        message:
          'Your UniiHub password was reset using OTP verification. If you did not perform this change, contact support immediately.',
        ctaLabel: 'Sign In',
        ctaUrl: '/login',
      },
      dedupeKey: `auth:reset:${user.id}:${Math.floor(Date.now() / 60000)}`,
      tags: ['auth-security'],
    });

    return { message: 'Password has been reset. You can now log in.' };
  },

  hashPassword(password) {
    return bcrypt.hash(password, SALT_ROUNDS);
  },
};
