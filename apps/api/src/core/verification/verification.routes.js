import { Router } from 'express';
import { ROLES } from '@uniihub/shared';
import { requireAuth } from '../../middleware/auth.js';
import { requireAdminScope } from '../../middleware/roles.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { verificationController } from './verification.controller.js';

export const verificationRouter = Router();

verificationRouter.post('/identity', requireAuth, asyncHandler(verificationController.submitIdentity));

verificationRouter.get(
  '/admin/identity',
  requireAuth,
  requireAdminScope('operations'),
  asyncHandler(verificationController.listQueue),
);
verificationRouter.patch(
  '/admin/users/:userId/identity',
  requireAuth,
  requireAdminScope('operations'),
  asyncHandler(verificationController.reviewIdentity),
);
verificationRouter.patch(
  '/admin/users/:userId/mobile',
  requireAuth,
  requireAdminScope('operations'),
  asyncHandler(verificationController.reviewMobile),
);
