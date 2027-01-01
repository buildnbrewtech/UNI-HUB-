import { ROLES, isValidEmail, normalizePhone, validatePreferences } from '@uniihub/shared';
import { ApiError } from '../../utils/ApiError.js';
import { auditService } from '../audit/audit.service.js';
import { User } from './user.model.js';

function cleanStringList(list = []) {
  return [...new Set(list.map((s) => String(s).trim()).filter(Boolean))];
}

function toNullableNumber(val) {
  if (val === undefined || val === null || val === '') return null;
  return Number(val);
}

export const usersService = {
  findById(id) {
    return User.findById(id);
  },

  findByEmail(email) {
    return User.findOne({ email: String(email).toLowerCase().trim() });
  },

  findByPhone(phone) {
    const normalized = normalizePhone(phone);
    if (!normalized) return Promise.resolve(null);
    return User.findOne({ phone: normalized });
  },

  findByIdentifierWithPassword(identifier) {
    const trimmed = String(identifier || '').trim();
    if (isValidEmail(trimmed)) {
      return User.findOne({ email: trimmed.toLowerCase() }).select('+passwordHash');
    }
    const phone = normalizePhone(trimmed);
    if (phone) {
      return User.findOne({ phone }).select('+passwordHash');
    }
    return Promise.resolve(null);
  },

  existsByEmail(email) {
    return User.exists({ email: String(email).toLowerCase().trim() });
  },

  existsByPhone(phone) {
    const normalized = normalizePhone(phone);
    if (!normalized) return Promise.resolve(null);
    return User.exists({ phone: normalized });
  },

  create({ name, email, phone, mobileVerified = false, passwordHash, roles, preferences }) {
    return User.create({
      name: String(name).trim(),
      email: String(email).toLowerCase().trim(),
      ...(phone && { phone: normalizePhone(phone) }),
      mobileVerified,
      passwordHash,
      roles,
      ...(preferences && { preferences }),
    });
  },

  async updatePassword(userId, passwordHash) {
    const user = await User.findById(userId);
    if (!user) throw ApiError.notFound('User not found');
    user.passwordHash = passwordHash;
    await user.save();
    return user;
  },

  async updateProfile(userId, { name, email, city, bio, verifiedPhone }) {
    const user = await User.findById(userId);
    if (!user) throw ApiError.notFound('User not found');

    if (name !== undefined) user.name = String(name).trim();
    if (city !== undefined) user.city = String(city).trim();
    if (bio !== undefined) user.bio = String(bio).trim();

    if (email !== undefined) {
      const normalizedEmail = String(email).toLowerCase().trim();
      if (normalizedEmail !== user.email) {
        const clash = await User.findOne({ email: normalizedEmail, _id: { $ne: user._id } });
        if (clash) throw ApiError.conflict('An account with this email already exists');
        user.email = normalizedEmail;
      }
    }

    if (verifiedPhone) {
      const clash = await User.findOne({ phone: verifiedPhone, _id: { $ne: user._id } });
      if (clash) throw ApiError.conflict('This mobile number is already linked to another account');
      user.phone = verifiedPhone;
      user.mobileVerified = true;
    }

    await user.save();
    return user;
  },

  async updatePreferences(userId, input = {}) {
    const user = await User.findById(userId);
    if (!user) throw ApiError.notFound('User not found');

    const errors = validatePreferences(input, user.roles);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    if (input.user && user.roles.includes(ROLES.USER)) {
      const u = input.user;
      const target = user.preferences.user;
      if (u.intent !== undefined) target.intent = u.intent;
      if (u.preferredCities !== undefined) target.preferredCities = cleanStringList(u.preferredCities);
      if (u.preferredLocalities !== undefined) target.preferredLocalities = cleanStringList(u.preferredLocalities);
      if (u.propertyTypes !== undefined) target.propertyTypes = [...new Set(u.propertyTypes)];
      if (u.budgetMin !== undefined) target.budgetMin = toNullableNumber(u.budgetMin);
      if (u.budgetMax !== undefined) target.budgetMax = toNullableNumber(u.budgetMax);
      if (
        target.budgetMin !== null &&
        target.budgetMax !== null &&
        target.budgetMax < target.budgetMin
      ) {
        throw ApiError.badRequest('Validation failed', {
          'user.budgetMax': 'Maximum budget must be greater than or equal to minimum budget',
        });
      }
      if (u.furnishing !== undefined) target.furnishing = u.furnishing;
      if (u.alertFrequency !== undefined) target.alertFrequency = u.alertFrequency;
    }

    if (input.owner && user.roles.includes(ROLES.OWNER)) {
      const o = input.owner;
      const target = user.preferences.owner;
      if (o.providerMode !== undefined) target.providerMode = o.providerMode;
      if (o.propertyTypes !== undefined) target.propertyTypes = [...new Set(o.propertyTypes)];
      if (o.cities !== undefined) target.cities = cleanStringList(o.cities);
      if (o.timeline !== undefined) target.timeline = o.timeline;
      if (o.preferredContactWindow !== undefined) target.preferredContactWindow = o.preferredContactWindow;
    }

    if (input.broker && user.roles.includes(ROLES.BROKER)) {
      const b = input.broker;
      const target = user.preferences.broker;
      if (b.agencyName !== undefined) target.agencyName = String(b.agencyName).trim();
      if (b.reraNumber !== undefined) target.reraNumber = String(b.reraNumber).trim();
      if (b.operatingCities !== undefined) target.operatingCities = cleanStringList(b.operatingCities);
      if (b.operatingLocalities !== undefined) target.operatingLocalities = cleanStringList(b.operatingLocalities);
      if (b.specializations !== undefined) target.specializations = [...new Set(b.specializations)];
      if (b.experienceYears !== undefined) target.experienceYears = toNullableNumber(b.experienceYears);
    }

    user.preferences.completedAt = new Date();
    await user.save();
    return user;
  },

  list() {
    return User.find().sort({ createdAt: -1 }).limit(100);
  },

  async setBlockedStatus(admin, targetUserId, { isBlocked, reason = '' }) {
    if (typeof isBlocked !== 'boolean') {
      throw ApiError.badRequest('isBlocked boolean is required');
    }
    if (admin.id === String(targetUserId)) {
      throw ApiError.badRequest('You cannot block your own admin account');
    }
    const user = await User.findById(targetUserId);
    if (!user) throw ApiError.notFound('User not found');

    user.isBlocked = isBlocked;
    user.blockedReason = isBlocked ? String(reason || 'Blocked by administrator').trim() : '';
    user.blockedAt = isBlocked ? new Date() : null;
    await user.save();

    await auditService.record({
      actor: admin,
      action: isBlocked ? 'user.blocked' : 'user.unblocked',
      targetType: 'User',
      targetId: user.id,
      summary: `${isBlocked ? 'Blocked' : 'Unblocked'} account ${user.email}`,
      metadata: { reason: user.blockedReason },
    });

    return user;
  },
};
