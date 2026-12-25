import { Router } from 'express';
import { ROLES, SELLER_ROLES } from '@uniihub/shared';
import { requireAuth, optionalAuth } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roles.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { propertyController as c } from './property.controller.js';
import {
  createPropertyRules,
  updatePropertyRules,
  propertyStatusRules,
} from './property.validation.js';

export const propertyRouter = Router();

// Seller (Owner or Broker)
propertyRouter.get('/mine', requireAuth, requireRole(...SELLER_ROLES), asyncHandler(c.listMine));
propertyRouter.post(
  '/',
  requireAuth,
  requireRole(...SELLER_ROLES),
  validate(createPropertyRules),
  asyncHandler(c.create),
);
propertyRouter.patch(
  '/:id',
  requireAuth,
  requireRole(...SELLER_ROLES, ROLES.ADMIN),
  validate(updatePropertyRules),
  asyncHandler(c.update),
);

// Admin
propertyRouter.get(
  '/admin/pending',
  requireAuth,
  requireRole(ROLES.ADMIN),
  asyncHandler(c.listPending),
);
propertyRouter.patch(
  '/:id/status',
  requireAuth,
  requireRole(ROLES.ADMIN),
  validate(propertyStatusRules),
  asyncHandler(c.setStatus),
);

// Public
propertyRouter.get('/', asyncHandler(c.listPublic));
propertyRouter.get('/:id', optionalAuth, asyncHandler(c.getById));
