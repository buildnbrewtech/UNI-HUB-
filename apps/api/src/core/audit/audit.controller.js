import { auditService } from './audit.service.js';

export const auditController = {
  async list(req, res) {
    const items = await auditService.list(req.query);
    res.json({ success: true, data: items });
  },
};
