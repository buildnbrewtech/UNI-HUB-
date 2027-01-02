import { MODERATION_STATUS } from '@uniihub/shared';
import { ApiError } from '../../utils/ApiError.js';
import { auditService } from '../audit/index.js';
import { filesService } from './file.service.js';

export const filesController = {
  async upload(req, res) {
    const category = req.body?.category || req.query?.category;
    const asset = await filesService.upload({
      user: req.user,
      file: req.file,
      category,
    });
    res.status(201).json({ success: true, data: asset });
  },

  async serveModeratedMedia(req, res) {
    const { buffer, mimeType, originalName, isPublicApproved } =
      await filesService.readModeratedMedia(req.params.id, req.user);

    res.setHeader('Content-Type', mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader(
      'Cache-Control',
      isPublicApproved ? 'public, max-age=300' : 'private, no-store, max-age=0',
    );
    res.setHeader('Content-Disposition', `inline; filename="${originalName}"`);
    res.send(buffer);
  },

  async createPrivateLink(req, res) {
    const data = await filesService.createPrivateSignedLink(req.params.id, req.user);
    res.json({ success: true, data });
  },

  async downloadPrivate(req, res) {
    const { buffer, mimeType, originalName } = await filesService.readPrivateWithSignedQuery(
      req.params.id,
      req.user,
      req.query,
    );
    res.setHeader('Content-Type', mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Content-Disposition', `inline; filename="${originalName}"`);
    res.send(buffer);
  },

  async moderateAsset(req, res) {
    const { status, note = '' } = req.body || {};
    const allowed = [MODERATION_STATUS.APPROVED, MODERATION_STATUS.REJECTED];
    if (!allowed.includes(status)) {
      throw ApiError.badRequest(`Status must be one of: ${allowed.join(', ')}`);
    }
    await filesService.setModerationStatus([req.params.id], req.user, status, note);
    await auditService.record({
      actor: req.user,
      action: `file.${status}`,
      targetType: 'FileAsset',
      targetId: req.params.id,
      summary: `Marked uploaded file ${status}`,
      metadata: { note },
    });
    res.json({ success: true, data: { id: req.params.id, moderationStatus: status } });
  },

  async deleteFile(req, res) {
    const result = await filesService.deleteFile(req.params.id, req.user);
    res.json({ success: true, data: result });
  },
};
