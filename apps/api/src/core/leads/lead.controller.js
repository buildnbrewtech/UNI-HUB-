import { leadsService } from './lead.service.js';

export const leadsController = {
  async listSent(req, res) {
    const data = await leadsService.listSentByBuyer(req.user);
    res.json({ success: true, data });
  },

  async listReceived(req, res) {
    const data = await leadsService.listReceivedBySeller(req.user, req.query);
    res.json({ success: true, data });
  },

  async respond(req, res) {
    const data = await leadsService.respondAsSeller(req.user, req.params.id, req.body || {});
    res.json({ success: true, data });
  },
};
