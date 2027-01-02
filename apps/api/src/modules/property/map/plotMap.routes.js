import { Router } from 'express';
import { ALL_ADMIN_ROLES, SELLER_ROLES } from '@uniihub/shared';
import { optionalAuth, requireAuth } from '../../../middleware/auth.js';
import { requireAdminScope, requireRole } from '../../../middleware/roles.js';
import { plotMapController } from './plotMap.controller.js';

export const plotMapRouter = Router();

// Public & shareable layout views (contact/coordinate protection enforced in service)
plotMapRouter.get('/', optionalAuth, plotMapController.listPublic);
plotMapRouter.get('/geocode', optionalAuth, plotMapController.geocode);
plotMapRouter.get('/share/:slug', optionalAuth, plotMapController.getByShareSlug);
plotMapRouter.get('/client-preview/:token', optionalAuth, plotMapController.getByClientPreviewToken);

// Seller (Owner / Broker) layout & private draft endpoints
plotMapRouter.get('/mine', requireAuth, requireRole(...SELLER_ROLES), plotMapController.listMine);
plotMapRouter.post('/', requireAuth, requireRole(...SELLER_ROLES), plotMapController.requestLayout);
plotMapRouter.patch(
  '/:id',
  requireAuth,
  requireRole(...SELLER_ROLES),
  plotMapController.updatePrivateLayout,
);
plotMapRouter.delete(
  '/:id',
  requireAuth,
  requireRole(...SELLER_ROLES),
  plotMapController.deletePrivateLayout,
);
plotMapRouter.patch(
  '/:id/seller-geometry',
  requireAuth,
  requireRole(...SELLER_ROLES),
  plotMapController.sellerUpdateGeometry,
);
plotMapRouter.post(
  '/:id/seller-plots',
  requireAuth,
  requireRole(...SELLER_ROLES),
  plotMapController.sellerAddPlot,
);
plotMapRouter.patch(
  '/:id/seller-plots/:plotId',
  requireAuth,
  requireRole(...SELLER_ROLES),
  plotMapController.sellerUpdatePlot,
);
plotMapRouter.delete(
  '/:id/seller-plots/:plotId',
  requireAuth,
  requireRole(...SELLER_ROLES),
  plotMapController.sellerDeletePlot,
);
plotMapRouter.post(
  '/:id/client-preview',
  requireAuth,
  requireRole(...SELLER_ROLES),
  plotMapController.manageClientPreview,
);
plotMapRouter.post(
  '/:id/submit',
  requireAuth,
  requireRole(...SELLER_ROLES),
  plotMapController.submitDraftLayout,
);
plotMapRouter.post(
  '/:id/revisions',
  requireAuth,
  requireRole(...SELLER_ROLES),
  plotMapController.saveRevision,
);
plotMapRouter.post(
  '/:id/revisions/decide',
  requireAuth,
  requireAdminScope('operations'),
  plotMapController.adminDecideRevision,
);
plotMapRouter.post(
  '/:id/provider-review',
  requireAuth,
  requireRole(...SELLER_ROLES),
  plotMapController.providerReviewMapping,
);
plotMapRouter.post(
  '/:id/withdraw-consent',
  requireAuth,
  requireRole(...SELLER_ROLES, ...ALL_ADMIN_ROLES),
  plotMapController.withdrawConsent,
);

// Admin layout moderation & plot drawing/editing (max 100 plots)
plotMapRouter.get(
  '/admin/queue',
  requireAuth,
  requireAdminScope('operations'),
  plotMapController.adminListQueue,
);
plotMapRouter.patch(
  '/:id/status',
  requireAuth,
  requireAdminScope('operations'),
  plotMapController.adminDecideLayout,
);
plotMapRouter.patch(
  '/:id/mapping-geometry',
  requireAuth,
  requireAdminScope('operations'),
  plotMapController.adminUpdateMappingGeometry,
);
plotMapRouter.patch(
  '/:id/mapping-workflow',
  requireAuth,
  requireAdminScope('operations'),
  plotMapController.adminUpdateMappingWorkflow,
);
plotMapRouter.post(
  '/:id/plots',
  requireAuth,
  requireAdminScope('operations'),
  plotMapController.adminAddPlot,
);
plotMapRouter.patch(
  '/:id/plots/:plotId',
  requireAuth,
  requireAdminScope('operations'),
  plotMapController.adminUpdatePlot,
);
plotMapRouter.delete(
  '/:id/plots/:plotId',
  requireAuth,
  requireAdminScope('operations'),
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
  requireRole(...SELLER_ROLES, ...ALL_ADMIN_ROLES),
  plotMapController.placeOrApproveHold,
);
plotMapRouter.delete(
  '/:id/plots/:plotId/hold',
  requireAuth,
  requireRole(...SELLER_ROLES, ...ALL_ADMIN_ROLES),
  plotMapController.releaseHold,
);

// Plot / layout free enquiry
plotMapRouter.post('/:id/enquiries', requireAuth, plotMapController.sendEnquiry);

// Single layout detail (kept after static paths)
plotMapRouter.get('/:id', optionalAuth, plotMapController.getById);
