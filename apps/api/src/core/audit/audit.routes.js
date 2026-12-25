import { Router } from 'express';
import { ROLES } from '@uniihub/shared';
import { requireAuth } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roles.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { auditController } from './audit.controller.js';

export const auditRouter = Router();

auditRouter.get('/', requireAuth, requireRole(ROLES.ADMIN), asyncHandler(auditController.list));
