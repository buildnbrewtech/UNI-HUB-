import { Router } from 'express';
import { ROLES } from '@uniihub/shared';
import { requireAuth } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roles.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { usersController } from './user.controller.js';

export const usersRouter = Router();

// Admin only: list users
usersRouter.get('/', requireAuth, requireRole(ROLES.ADMIN), asyncHandler(usersController.list));
