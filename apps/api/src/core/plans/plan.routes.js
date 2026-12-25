import { Router } from 'express';
import { ROLES, SELLER_ROLES } from '@uniihub/shared';
import { requireAuth } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roles.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { plansController } from './plan.controller.js';

export const plansRouter = Router();

plansRouter.get('/config', plansController.config);
plansRouter.get(
  '/crm-access',
  requireAuth,
  requireRole(...SELLER_ROLES),
  plansController.crmAccessCheck,
);

plansRouter.get(
  '/admin/sellers',
  requireAuth,
  requireRole(ROLES.ADMIN),
  asyncHandler(plansController.adminListSellers),
);
plansRouter.patch(
  '/admin/users/:userId',
  requireAuth,
  requireRole(ROLES.ADMIN),
  asyncHandler(plansController.adminAssignPlan),
);
