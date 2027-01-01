import { Router } from 'express';
import multer from 'multer';
import { ROLES } from '@uniihub/shared';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { requireAdminScope } from '../../middleware/roles.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { filesController } from './file.controller.js';
import { MAX_UPLOAD_BYTES } from './magicBytes.js';

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
});

export const filesRouter = Router();

filesRouter.post(
  '/upload',
  requireAuth,
  uploadMiddleware.single('file'),
  asyncHandler(filesController.upload),
);

// Public photos/brochures (strictly gated until moderationStatus === 'approved')
filesRouter.get('/media/:id', optionalAuth, asyncHandler(filesController.serveModeratedMedia));

// Private identity & ownership documents: short-lived authenticated links only
filesRouter.post('/private/:id/link', requireAuth, asyncHandler(filesController.createPrivateLink));
filesRouter.get('/private/:id/download', requireAuth, asyncHandler(filesController.downloadPrivate));

// Admin explicit media moderation
filesRouter.patch(
  '/:id/moderation',
  requireAuth,
  requireAdminScope('operations'),
  asyncHandler(filesController.moderateAsset),
);

// Uploader or admin file deletion
filesRouter.delete('/:id', requireAuth, asyncHandler(filesController.deleteFile));
