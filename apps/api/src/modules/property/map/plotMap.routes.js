import { Router } from 'express';
import { ROLES, SELLER_ROLES } from '@uniihub/shared';
import { optionalAuth, requireAuth } from '../../../middleware/auth.js';
import { requireRole } from '../../../middleware/roles.js';
import { plotMapController } from './plotMap.controller.js';

export const plotMapRouter = Router();

// Public & shareable layout views (contact/coordinate protection enforced in service)
plotMapRouter.get('/', optionalAuth, plotMapController.listPublic);
plotMapRouter.get('/share/:slug', optionalAuth, plotMapController.getByShareSlug);

// Seller (Owner / Broker) layout endpoints
plotMapRouter.get('/mine', requireAuth, requireRole(...SELLER_ROLES), plotMapController.listMine);
plotMapRouter.post('/', requireAuth, requireRole(...SELLER_ROLES), plotMapController.requestLayout);
plotMapRouter.post(
  '/:id/withdraw-consent',
  requireAuth,
  requireRole(...SELLER_ROLES, ROLES.ADMIN),
  plotMapController.withdrawConsent,
);

// Admin layout moderation & plot drawing/editing (max 100 plots)
plotMapRouter.get(
  '/admin/queue',
  requireAuth,
  requireRole(ROLES.ADMIN),
  plotMapController.adminListQueue,
);
plotMapRouter.patch(
  '/:id/status',
  requireAuth,
  requireRole(ROLES.ADMIN),
  plotMapController.adminDecideLayout,
);
plotMapRouter.post(
  '/:id/plots',
  requireAuth,
  requireRole(ROLES.ADMIN),
  plotMapController.adminAddPlot,
);
plotMapRouter.patch(
  '/:id/plots/:plotId',
  requireAuth,
  requireRole(ROLES.ADMIN),
  plotMapController.adminUpdatePlot,
);
plotMapRouter.delete(
  '/:id/plots/:plotId',
  requireAuth,
  requireRole(ROLES.ADMIN),
  plotMapController.adminDeletePlot,
);

// Timed 24h plot holds: buyer requests, seller/admin places/approves or releases
plotMapRouter.post(
  '/:id/plots/:plotId/hold-request',
  requireAuth,
  plotMapController.requestPlotHold,
);
plotMapRouter.post(
  '/:id/plots/:plotId/hold',
  requireAuth,
  requireRole(...SELLER_ROLES, ROLES.ADMIN),
  plotMapController.placeOrApproveHold,
);
plotMapRouter.delete(
  '/:id/plots/:plotId/hold',
  requireAuth,
  requireRole(...SELLER_ROLES, ROLES.ADMIN),
  plotMapController.releaseHold,
);

// Plot / layout free enquiry
plotMapRouter.post('/:id/enquiries', requireAuth, plotMapController.sendEnquiry);

// Single layout detail (kept after static paths)
plotMapRouter.get('/:id', optionalAuth, plotMapController.getById);
