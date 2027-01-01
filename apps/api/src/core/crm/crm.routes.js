import { Router } from 'express';
import { SELLER_ROLES } from '@uniihub/shared';
import { requireAuth } from '../../middleware/auth.js';
import { requireRole } from '../../middleware/roles.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { crmController } from './crm.controller.js';

export const crmRouter = Router();

crmRouter.use(requireAuth, requireRole(...SELLER_ROLES));

crmRouter.get('/overview', asyncHandler(crmController.overview));
crmRouter.get('/leads', asyncHandler(crmController.listLeads));
crmRouter.post('/leads', asyncHandler(crmController.createLead));
crmRouter.patch('/leads/:id', asyncHandler(crmController.updateLead));
crmRouter.put('/custom-stages', asyncHandler(crmController.setCustomStages));

crmRouter.get('/customers', asyncHandler(crmController.listCustomers));
crmRouter.post('/customers', asyncHandler(crmController.createCustomer));
crmRouter.post('/customers/:id/notes', asyncHandler(crmController.addCustomerNote));

crmRouter.get('/reminders', asyncHandler(crmController.listReminders));
crmRouter.post('/reminders', asyncHandler(crmController.createReminder));
crmRouter.patch('/reminders/:id', asyncHandler(crmController.updateReminderStatus));

crmRouter.get('/payment-reminders', asyncHandler(crmController.listPaymentReminders));
crmRouter.post('/payment-reminders', asyncHandler(crmController.createPaymentReminder));
crmRouter.patch('/payment-reminders/:id', asyncHandler(crmController.updatePaymentReminder));
crmRouter.delete('/payment-reminders/:id', asyncHandler(crmController.deletePaymentReminder));

crmRouter.get('/visits', asyncHandler(crmController.listVisits));
crmRouter.patch('/visits/:leadId', asyncHandler(crmController.updateVisit));

crmRouter.get('/analytics', asyncHandler(crmController.analytics));
