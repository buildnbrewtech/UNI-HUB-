import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { requireAdminScope } from '../../middleware/roles.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { auditController } from './audit.controller.js';

export const auditRouter = Router();

auditRouter.get('/', requireAuth, requireAdminScope('audit'), asyncHandler(auditController.list));
