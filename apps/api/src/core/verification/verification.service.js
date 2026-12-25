import {
  FILE_CATEGORIES,
  MODERATION_STATUS,
  VERIFICATION_STATUS,
} from '@uniihub/shared';
import { ApiError } from '../../utils/ApiError.js';
import { auditService } from '../audit/audit.service.js';
import { filesService } from '../files/file.service.js';
import { notificationService } from '../notifications/notification.service.js';
import { User } from '../users/user.model.js';

export const verificationService = {
  async submitIdentity(user, { fileId }) {
    if (!fileId) throw ApiError.badRequest('Identity document fileId is required');
    await filesService.findOwnedAssets(user.id, [fileId], FILE_CATEGORIES.IDENTITY_DOC);

    const doc = await User.findById(user.id);
    if (!doc) throw ApiError.notFound('User not found');

    doc.identityVerification = {
      status: VERIFICATION_STATUS.PENDING,
      documentFile: fileId,
      submittedAt: new Date(),
      reviewedBy: null,
      reviewedAt: null,
      note: '',
    };
    await doc.save();

    await auditService.record({
      actor: user,
      action: 'verification.identity_submitted',
      targetType: 'User',
      targetId: doc.id,
      summary: 'Submitted identity verification document',
      metadata: { fileId },
    });

    return doc;
  },

  listIdentityQueue({ status = VERIFICATION_STATUS.PENDING } = {}) {
    const filter = status === 'all' ? {} : { 'identityVerification.status': status };
    return User.find(filter)
      .sort({ 'identityVerification.submittedAt': 1, createdAt: -1 })
      .limit(100);
  },

  async reviewIdentity(admin, userId, { status, note = '' }) {
    const allowed = [VERIFICATION_STATUS.VERIFIED, VERIFICATION_STATUS.REJECTED];
    if (!allowed.includes(status)) {
      throw ApiError.badRequest(`Status must be one of: ${allowed.join(', ')}`);
    }

    const user = await User.findById(userId);
    if (!user) throw ApiError.notFound('User not found');

    user.identityVerification.status = status;
    user.identityVerification.reviewedBy = admin.id;
    user.identityVerification.reviewedAt = new Date();
    user.identityVerification.note = String(note || '').trim();
    await user.save();

    if (user.identityVerification.documentFile) {
      await filesService.setModerationStatus(
        [user.identityVerification.documentFile],
        admin,
        status === VERIFICATION_STATUS.VERIFIED
          ? MODERATION_STATUS.APPROVED
          : MODERATION_STATUS.REJECTED,
        note,
      );
    }

    await notificationService.create({
      userId: user.id,
      type: 'verification_update',
      title: `Identity check ${status}`,
      body:
        status === VERIFICATION_STATUS.VERIFIED
          ? 'Your identity document has been verified by UniiHub.'
          : `Your identity document was rejected: ${note || 'Please upload a clearer document.'}`,
      link: '/dashboard/profile',
    });

    await auditService.record({
      actor: admin,
      action: `verification.identity_${status}`,
      targetType: 'User',
      targetId: user.id,
      summary: `Marked identity verification ${status} for ${user.email}`,
      metadata: { note },
    });

    return user;
  },

  async reviewMobile(admin, userId, { mobileVerified, note = '' }) {
    if (typeof mobileVerified !== 'boolean') {
      throw ApiError.badRequest('mobileVerified boolean is required');
    }
    const user = await User.findById(userId);
    if (!user) throw ApiError.notFound('User not found');

    user.mobileVerified = mobileVerified;
    await user.save();

    await auditService.record({
      actor: admin,
      action: mobileVerified ? 'verification.mobile_verified' : 'verification.mobile_revoked',
      targetType: 'User',
      targetId: user.id,
      summary: `Set mobileVerified=${mobileVerified} for ${user.email}`,
      metadata: { note },
    });

    return user;
  },
};
