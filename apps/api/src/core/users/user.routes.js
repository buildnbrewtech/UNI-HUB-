import { Router } from 'express';
import { ROLES, validateProfileUpdate } from '@uniihub/shared';
import { requireAuth } from '../../middleware/auth.js';
import { requireAdminScope } from '../../middleware/roles.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { usersController } from './user.controller.js';

export const usersRouter = Router();

usersRouter.get('/me', requireAuth, usersController.getMe);
usersRouter.patch('/me', requireAuth, validate(validateProfileUpdate), asyncHandler(usersController.updateMe));
usersRouter.patch('/me/preferences', requireAuth, asyncHandler(usersController.updatePreferences));

// Admin only (Operations / Super Admin): list users and block/unblock accounts
usersRouter.get('/', requireAuth, requireAdminScope('operations'), asyncHandler(usersController.list));
usersRouter.patch(
  '/:id/block',
  requireAuth,
  requireAdminScope('operations'),
  asyncHandler(usersController.setBlocked),
);
