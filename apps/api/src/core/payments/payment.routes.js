import { Router } from 'express';
import { ROLES } from '@uniihub/shared';
import { requireAuth } from '../../middleware/auth.js';
import { requireAdminScope } from '../../middleware/roles.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { paymentsController } from './payment.controller.js';

export const paymentsRouter = Router();

paymentsRouter.get('/pricing', paymentsController.pricing);

// Raw-body HMAC-verified Razorpay webhook (no browser cookie required)
paymentsRouter.post('/webhook', asyncHandler(paymentsController.webhook));

paymentsRouter.post('/orders', requireAuth, asyncHandler(paymentsController.createOrder));
paymentsRouter.post('/dev-simulate', requireAuth, asyncHandler(paymentsController.devSimulate));
paymentsRouter.post('/verify', requireAuth, asyncHandler(paymentsController.verifyCheckout));
paymentsRouter.get('/my', requireAuth, asyncHandler(paymentsController.listMyPayments));
paymentsRouter.get('/:id/receipt', requireAuth, asyncHandler(paymentsController.receipt));

paymentsRouter.get(
  '/admin/orders',
  requireAuth,
  requireAdminScope('finance'),
  asyncHandler(paymentsController.adminList),
);
paymentsRouter.post(
  '/admin/orders/:id/refund',
  requireAuth,
  requireAdminScope('finance'),
  asyncHandler(paymentsController.adminRefund),
);
