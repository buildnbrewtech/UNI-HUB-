import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { notificationController } from './notification.controller.js';

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);
notificationsRouter.get('/', asyncHandler(notificationController.list));
notificationsRouter.patch('/:id/read', asyncHandler(notificationController.markRead));
notificationsRouter.post('/read-all', asyncHandler(notificationController.markAllRead));
