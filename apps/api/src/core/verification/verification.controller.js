import { verificationService } from './verification.service.js';

export const verificationController = {
  async submitIdentity(req, res) {
    const user = await verificationService.submitIdentity(req.user, req.body || {});
    res.json({ success: true, data: { user } });
  },

  async listQueue(req, res) {
    const items = await verificationService.listIdentityQueue(req.query);
    res.json({ success: true, data: items });
  },

  async reviewIdentity(req, res) {
    const user = await verificationService.reviewIdentity(
      req.user,
      req.params.userId,
      req.body || {},
    );
    res.json({ success: true, data: { user } });
  },

  async reviewMobile(req, res) {
    const user = await verificationService.reviewMobile(
      req.user,
      req.params.userId,
      req.body || {},
    );
    res.json({ success: true, data: { user } });
  },
};
