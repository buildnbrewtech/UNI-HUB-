import { Router } from 'express';
import { SELLER_ROLES } from '@uniihub/shared';
import { requireAuth } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roles.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { leadsController } from './lead.controller.js';

export const leadsRouter = Router();

leadsRouter.use(requireAuth);
leadsRouter.get('/mine', asyncHandler(leadsController.listSent));
leadsRouter.get('/received', requireRole(...SELLER_ROLES), asyncHandler(leadsController.listReceived));
leadsRouter.patch('/:id/respond', requireRole(...SELLER_ROLES), asyncHandler(leadsController.respond));
