import { Router } from 'express';
import { ROLES, SELLER_ROLES } from '@uniihub/shared';
import { requireAuth } from '../../middleware/auth.js';
import { requireAdminScope, requireRole } from '../../middleware/roles.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { plansController } from './plan.controller.js';

export const plansRouter = Router();

plansRouter.get('/config', asyncHandler(plansController.config));
plansRouter.get(
  '/crm-access',
  requireAuth,
  requireRole(...SELLER_ROLES),
  asyncHandler(plansController.crmAccessCheck),
);

plansRouter.get(
  '/admin/sellers',
  requireAuth,
  requireAdminScope('finance'),
  asyncHandler(plansController.adminListSellers),
);
plansRouter.patch(
  '/admin/users/:userId',
  requireAuth,
  requireAdminScope('finance'),
  asyncHandler(plansController.adminAssignPlan),
);
