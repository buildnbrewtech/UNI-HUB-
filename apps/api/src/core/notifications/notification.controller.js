import { notificationService } from './notification.service.js';

export const notificationController = {
  async list(req, res) {
    const data = await notificationService.listForUser(req.user.id, req.query);
    res.json({ success: true, data });
  },

  async markRead(req, res) {
    const data = await notificationService.markRead(req.params.id, req.user.id);
    res.json({ success: true, data });
  },

  async markAllRead(req, res) {
    const data = await notificationService.markAllRead(req.user.id);
    res.json({ success: true, data });
  },
};
