import { Router } from 'express';
import { ROLES, SELLER_ROLES } from '@uniihub/shared';
import { optionalAuth, requireAuth } from '../../middleware/auth.js';
import { requireAdminScope, requireRole } from '../../middleware/roles.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { propertyController as c } from './property.controller.js';

export const propertyRouter = Router();

// ---------- User discovery, shortlist, compare, share ----------
propertyRouter.get('/matches', requireAuth, asyncHandler(c.listMatches));
propertyRouter.get('/compare', asyncHandler(c.compare));
propertyRouter.get('/shortlist', requireAuth, asyncHandler(c.listShortlist));
propertyRouter.get('/share/:slug', optionalAuth, asyncHandler(c.getByShareSlug));

// ---------- Seller (Owner & Broker) ----------
propertyRouter.get(
  '/seller/plan-usage',
  requireAuth,
  requireRole(...SELLER_ROLES),
  asyncHandler(c.sellerPlanUsage),
);
propertyRouter.get(
  '/seller/analytics',
  requireAuth,
  requireRole(...SELLER_ROLES),
  asyncHandler(c.sellerAnalytics),
);
propertyRouter.get('/mine', requireAuth, requireRole(...SELLER_ROLES), asyncHandler(c.listMine));
propertyRouter.post('/', requireAuth, requireRole(...SELLER_ROLES), asyncHandler(c.create));
propertyRouter.patch(
  '/:id',
  requireAuth,
  requireRole(...SELLER_ROLES, ROLES.ADMIN),
  asyncHandler(c.update),
);
propertyRouter.patch(
  '/:id/seller-status',
  requireAuth,
  requireRole(...SELLER_ROLES),
  asyncHandler(c.changeSellerStatus),
);
propertyRouter.post(
  '/:id/withdraw-consent',
  requireAuth,
  requireRole(...SELLER_ROLES),
  asyncHandler(c.withdrawConsent),
);
propertyRouter.post(
  '/:id/reconfirm',
  requireAuth,
  requireRole(...SELLER_ROLES),
  asyncHandler(c.reconfirm),
);

// ---------- Admin moderation, checks, expiry, duplicates, reports ----------
propertyRouter.get(
  '/admin/pending',
  requireAuth,
  requireAdminScope('operations'),
  asyncHandler(c.adminListQueue),
);
propertyRouter.post(
  '/admin/expire-sweep',
  requireAuth,
  requireAdminScope('operations'),
  asyncHandler(c.adminExpireSweep),
);
propertyRouter.get(
  '/admin/duplicates',
  requireAuth,
  requireAdminScope('operations'),
  asyncHandler(c.adminListDuplicates),
);
propertyRouter.patch(
  '/admin/duplicates/:id',
  requireAuth,
  requireAdminScope('operations'),
  asyncHandler(c.adminResolveDuplicate),
);
propertyRouter.get(
  '/admin/reports',
  requireAuth,
  requireAdminScope('support'),
  asyncHandler(c.adminListReports),
);
propertyRouter.patch(
  '/admin/reports/:reportId',
  requireAuth,
  requireAdminScope('support'),
  asyncHandler(c.adminResolveReport),
);
propertyRouter.patch(
  '/:id/status',
  requireAuth,
  requireAdminScope('operations'),
  asyncHandler(c.adminDecide),
);
propertyRouter.patch(
  '/:id/verification',
  requireAuth,
  requireAdminScope('operations'),
  asyncHandler(c.adminVerifyCheck),
);

// ---------- Logged-in user interactions on a property ----------
propertyRouter.post('/:id/shortlist', requireAuth, asyncHandler(c.addShortlist));
propertyRouter.delete('/:id/shortlist', requireAuth, asyncHandler(c.removeShortlist));
propertyRouter.post('/:id/enquiries', requireAuth, asyncHandler(c.createLead));
propertyRouter.post('/:id/reports', requireAuth, asyncHandler(c.createReport));

// ---------- Public list & detail ----------
propertyRouter.get('/', asyncHandler(c.listPublic));
propertyRouter.get('/:id', optionalAuth, asyncHandler(c.getById));
