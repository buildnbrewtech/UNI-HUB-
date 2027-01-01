import {
  FILE_CATEGORIES,
  MODERATION_STATUS,
  VERIFICATION_STATUS,
} from '@uniihub/shared';
import { ApiError } from '../../utils/ApiError.js';
import { auditService } from '../audit/audit.service.js';
import { filesService } from '../files/file.service.js';
import { emailService, notificationService } from '../notifications/index.js';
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

    await emailService.sendTemplateEmailSafe({
      toEmail: doc.email,
      toName: doc.name,
      template: 'verification_status',
      variables: {
        name: doc.name,
        subject: 'Verification Submitted & Under Review — UniiHub',
        heading: 'Your verification documents are under review',
        message:
          'We have received your identity verification document. Our team will review it shortly and notify you once verified.',
        details: [{ label: 'Status', value: 'Under Review (Pending)' }],
        ctaLabel: 'View Verification Status',
        ctaUrl: '/dashboard/profile',
      },
      dedupeKey: `verify:submitted:${doc.id}:${fileId}`,
      tags: ['verification'],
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

    const isVerified = status === VERIFICATION_STATUS.VERIFIED;
    await emailService.sendTemplateEmailSafe({
      toEmail: user.email,
      toName: user.name,
      template: 'verification_status',
      variables: {
        name: user.name,
        subject: isVerified
          ? 'Verification Approved — UniiHub'
          : 'Verification Needs Attention — UniiHub',
        heading: isVerified
          ? 'Your identity verification is approved'
          : 'Additional documents or resubmission required',
        message: isVerified
          ? 'Your identity verification has been approved. Your verified badge is now active on your UniiHub profile and listings.'
          : `Your verification submission could not be approved. Reason: ${note || 'Please upload a clearer document.'}`,
        details: [
          { label: 'Verification Status', value: isVerified ? 'Approved' : 'Rejected / Resubmit' },
          ...(!isVerified && note ? [{ label: 'Reviewer Note', value: note }] : []),
        ],
        ctaLabel: isVerified ? 'Open Dashboard' : 'Re-upload Document',
        ctaUrl: '/dashboard/profile',
      },
      dedupeKey: `verify:identity:${user.id}:${status}:${note}`,
      tags: ['verification'],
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

    if (mobileVerified && user.identityVerification?.status === VERIFICATION_STATUS.VERIFIED) {
      await emailService.sendTemplateEmailSafe({
        toEmail: user.email,
        toName: user.name,
        template: 'verification_status',
        variables: {
          name: user.name,
          subject: 'Profile Verification Completed — UniiHub',
          heading: 'Your UniiHub profile verification is complete',
          message:
            'Both your mobile number and identity verification checks are now complete. Your account is active with verified status.',
          details: [{ label: 'Account Status', value: 'Active & Verified' }],
          ctaLabel: 'Open Dashboard',
          ctaUrl: '/dashboard',
        },
        dedupeKey: `verify:profile-complete:${user.id}`,
        tags: ['verification'],
      });
    }

    return user;
  },
};
