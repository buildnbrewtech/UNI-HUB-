import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { requireAdminScope } from '../../middleware/roles.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { adminController } from './admin.controller.js';

export const adminRouter = Router();

// Overview & Analytics
adminRouter.get('/overview', requireAuth, requireAdminScope('overview'), asyncHandler(adminController.getOverview));

// User Management
adminRouter.get('/users', requireAuth, requireAdminScope('operations'), asyncHandler(adminController.listUsers));
adminRouter.get('/users/:id', requireAuth, requireAdminScope('operations'), asyncHandler(adminController.getUserDetails));
adminRouter.patch('/users/:id', requireAuth, requireAdminScope('operations'), asyncHandler(adminController.updateUser));

// Broker & Owner Provider Management
adminRouter.get('/providers', requireAuth, requireAdminScope('operations'), asyncHandler(adminController.listProviders));
adminRouter.post(
  '/providers/:id/request-docs',
  requireAuth,
  requireAdminScope('operations'),
  asyncHandler(adminController.requestAdditionalDocs),
);

// Dynamic Plan & Feature Management
adminRouter.get('/plans', requireAuth, requireAdminScope('finance'), asyncHandler(adminController.listPlans));
adminRouter.post('/plans', requireAuth, requireAdminScope('finance'), asyncHandler(adminController.createPlan));
adminRouter.patch('/plans/:id', requireAuth, requireAdminScope('finance'), asyncHandler(adminController.updatePlan));
adminRouter.delete('/plans/:id', requireAuth, requireAdminScope('finance'), asyncHandler(adminController.archivePlan));

// Finance & Revenue Summary
adminRouter.get('/finance/summary', requireAuth, requireAdminScope('finance'), asyncHandler(adminController.getFinanceSummary));

// Promotions
adminRouter.get('/promotions', requireAuth, requireAdminScope('overview'), asyncHandler(adminController.listPromotions));
adminRouter.post('/promotions', requireAuth, requireAdminScope('finance'), asyncHandler(adminController.createPromotion));
adminRouter.patch('/promotions/:id', requireAuth, requireAdminScope('finance'), asyncHandler(adminController.updatePromotion));
adminRouter.delete('/promotions/:id', requireAuth, requireAdminScope('finance'), asyncHandler(adminController.deletePromotion));

// Support & Complaints
adminRouter.get('/tickets', requireAuth, requireAdminScope('support'), asyncHandler(adminController.listTickets));
adminRouter.post('/tickets', requireAuth, requireAdminScope('support'), asyncHandler(adminController.createTicket));
adminRouter.patch('/tickets/:id', requireAuth, requireAdminScope('support'), asyncHandler(adminController.updateTicket));
adminRouter.post('/tickets/:id/notes', requireAuth, requireAdminScope('support'), asyncHandler(adminController.addTicketNote));

// Admin Staff (Super Admin only)
adminRouter.get('/staff', requireAuth, requireAdminScope('super_admin'), asyncHandler(adminController.listStaff));
adminRouter.post('/staff', requireAuth, requireAdminScope('super_admin'), asyncHandler(adminController.createStaff));
adminRouter.patch('/staff/:userId/role', requireAuth, requireAdminScope('super_admin'), asyncHandler(adminController.assignRole));

// Platform Settings & Service Registry (Super Admin only for edits)
adminRouter.get('/settings', requireAuth, requireAdminScope('overview'), asyncHandler(adminController.getSettings));
adminRouter.patch('/settings', requireAuth, requireAdminScope('super_admin'), asyncHandler(adminController.updateSettings));
adminRouter.get('/services', requireAuth, requireAdminScope('overview'), asyncHandler(adminController.listServices));
adminRouter.patch('/services/:key', requireAuth, requireAdminScope('super_admin'), asyncHandler(adminController.updateService));
