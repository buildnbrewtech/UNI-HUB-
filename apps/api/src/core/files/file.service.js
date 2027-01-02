import crypto from 'node:crypto';
import { MODERATION_STATUS, hasAdminScope } from '@uniihub/shared';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { auditService } from '../audit/index.js';
import { cloudinaryAdapter } from './cloudinary.adapter.js';
import { FileAsset } from './file.model.js';
import { validateUploadedFile } from './magicBytes.js';
import { privateStorageAdapter } from './privateStorage.adapter.js';

const isAdmin = (user) => hasAdminScope(user, 'operations');
const isUploader = (user, fileDoc) =>
  Boolean(user) && String(fileDoc.uploader?._id ?? fileDoc.uploader) === user.id;
const isCloudinaryProvider = (provider) =>
  provider === 'cloudinary' || provider === 'cloudinary_staging' || provider === 'local_staging';

function signPrivateLink(fileId, userId, expiresMs) {
  return crypto
    .createHmac('sha256', env.jwtSecret)
    .update(`private-file:${fileId}:${userId}:${expiresMs}`)
    .digest('hex');
}

function safeCompareHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

function sanitizeFilename(name) {
  return String(name || 'document')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);
}

export const filesService = {
  async upload({ user, file, category }) {
    const { detectedMime, ext, policy } = validateUploadedFile(file, category);

    let provider;
    let storageKey;
    let remoteUrl = '';

    if (policy.visibility === 'private') {
      if (env.privateS3.enabled || (!env.cloudinary.enabled && !env.useCloudinaryForPrivate)) {
        const uploaded = await privateStorageAdapter.upload({
          buffer: file.buffer,
          mimeType: detectedMime,
          category,
          ext,
        });
        provider = uploaded.provider;
        storageKey = uploaded.storageKey;
      } else {
        const uploaded = await cloudinaryAdapter.upload({
          buffer: file.buffer,
          mimeType: detectedMime,
          category,
          ext,
          visibility: 'private',
        });
        provider = uploaded.provider;
        storageKey = uploaded.storageKey;
        remoteUrl = uploaded.remoteUrl;
      }
    } else {
      const uploaded = await cloudinaryAdapter.upload({
        buffer: file.buffer,
        mimeType: detectedMime,
        category,
        ext,
        visibility: policy.visibility,
      });
      provider = uploaded.provider;
      storageKey = uploaded.storageKey;
      remoteUrl = uploaded.remoteUrl;
    }

    const asset = await FileAsset.create({
      uploader: user.id,
      category,
      visibility: policy.visibility,
      originalName: sanitizeFilename(file.originalname),
      mimeType: detectedMime,
      sizeBytes: file.buffer.length,
      provider,
      storageKey,
      remoteUrl,
      moderationStatus: MODERATION_STATUS.PENDING,
    });

    return asset;
  },

  async findOwnedAssets(userId, ids = [], expectedCategory) {
    if (!ids.length) return [];
    const docs = await FileAsset.find({
      _id: { $in: ids },
      uploader: userId,
      category: expectedCategory,
    });
    if (docs.length !== new Set(ids.map(String)).size) {
      throw ApiError.badRequest(`One or more ${expectedCategory} files are invalid or not owned by you`);
    }
    return docs;
  },

  async setModerationStatus(ids, adminUser, status, note = '') {
    if (!ids?.length) return;
    await FileAsset.updateMany(
      { _id: { $in: ids } },
      {
        $set: {
          moderationStatus: status,
          reviewedBy: adminUser.id,
          reviewedAt: new Date(),
          moderationNote: note,
        },
      },
    );
  },

  /**
   * Serves photos and brochures ONLY when approved by admin (or to the uploader / admin for preview).
   */
  async readModeratedMedia(fileId, viewer) {
    const fileDoc = await FileAsset.findById(fileId).select('+storageKey +remoteUrl');
    if (!fileDoc || fileDoc.visibility !== 'moderated_public') {
      throw ApiError.notFound('File not found');
    }

    const allowed =
      fileDoc.moderationStatus === MODERATION_STATUS.APPROVED ||
      isUploader(viewer, fileDoc) ||
      isAdmin(viewer);

    if (!allowed) {
      throw ApiError.notFound('File not found');
    }

    const buffer = await cloudinaryAdapter.readBuffer(fileDoc);
    return {
      buffer,
      mimeType: fileDoc.mimeType,
      originalName: fileDoc.originalName,
      isPublicApproved: fileDoc.moderationStatus === MODERATION_STATUS.APPROVED,
    };
  },

  /**
   * Issues a short-lived signed download link for private identity / ownership documents.
   * Strictly accessible only to the uploader and admin.
   */
  async createPrivateSignedLink(fileId, viewer) {
    const fileDoc = await FileAsset.findById(fileId);
    if (!fileDoc || fileDoc.visibility !== 'private') {
      throw ApiError.notFound('Document not found');
    }
    if (!isUploader(viewer, fileDoc) && !isAdmin(viewer)) {
      throw ApiError.forbidden('You do not have access to this private document');
    }

    const expiresMs = Date.now() + env.privateLinkTtlSeconds * 1000;
    const sig = signPrivateLink(fileDoc.id, viewer.id, expiresMs);

    await auditService.record({
      actor: viewer,
      action: 'file.private_link_issued',
      targetType: 'FileAsset',
      targetId: fileDoc.id,
      summary: `Issued short-lived private link for ${fileDoc.category} (${fileDoc.originalName})`,
      metadata: { category: fileDoc.category },
    });

    return {
      fileId: fileDoc.id,
      url: `/api/v1/files/private/${fileDoc.id}/download?uid=${viewer.id}&expires=${expiresMs}&sig=${sig}`,
      expiresAt: new Date(expiresMs).toISOString(),
      ttlSeconds: env.privateLinkTtlSeconds,
    };
  },

  async readPrivateWithSignedQuery(fileId, viewer, { uid, expires, sig }) {
    if (!viewer || !uid || !expires || !sig) {
      throw ApiError.forbidden('Valid authenticated signed link is required');
    }
    if (viewer.id !== String(uid)) {
      throw ApiError.forbidden('Signed link is bound to a different session');
    }
    const expiresMs = Number(expires);
    if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
      throw ApiError.forbidden('Signed document link has expired');
    }

    const fileDoc = await FileAsset.findById(fileId).select('+storageKey +remoteUrl');
    if (!fileDoc || fileDoc.visibility !== 'private') {
      throw ApiError.notFound('Document not found');
    }
    if (!isUploader(viewer, fileDoc) && !isAdmin(viewer)) {
      throw ApiError.forbidden('You do not have access to this private document');
    }

    const expectedSig = signPrivateLink(fileDoc.id, viewer.id, expiresMs);
    if (!safeCompareHex(String(sig), expectedSig)) {
      throw ApiError.forbidden('Invalid signed document link');
    }

    const buffer = isCloudinaryProvider(fileDoc.provider)
      ? await cloudinaryAdapter.readBuffer(fileDoc)
      : await privateStorageAdapter.readBuffer(fileDoc);

    return {
      buffer,
      mimeType: fileDoc.mimeType,
      originalName: fileDoc.originalName,
    };
  },

  async deleteFile(fileId, actor) {
    const fileDoc = await FileAsset.findById(fileId).select('+storageKey +remoteUrl');
    if (!fileDoc) throw ApiError.notFound('File not found');
    if (!isUploader(actor, fileDoc) && !isAdmin(actor)) {
      throw ApiError.forbidden('You do not have permission to delete this file');
    }

    if (isCloudinaryProvider(fileDoc.provider)) {
      await cloudinaryAdapter.deleteAsset(fileDoc);
    }

    await fileDoc.deleteOne();
    await auditService.record({
      actor,
      action: 'file.deleted',
      targetType: 'FileAsset',
      targetId: fileId,
      summary: `Deleted ${fileDoc.category} file (${fileDoc.originalName})`,
      metadata: { provider: fileDoc.provider, visibility: fileDoc.visibility },
    });

    return { deleted: true, id: fileId, provider: fileDoc.provider };
  },
};
