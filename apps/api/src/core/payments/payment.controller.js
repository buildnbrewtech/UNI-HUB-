import { paymentsService } from './payment.service.js';

export const paymentsController = {
  pricing(req, res) {
    res.json({ success: true, data: paymentsService.getPricingSummary() });
  },

  async createOrder(req, res) {
    const data = await paymentsService.createOrder(req.user, req.body || {});
    res.status(201).json({ success: true, data });
  },

  async devSimulate(req, res) {
    const data = await paymentsService.buildDevSimulationCredentials(req.user, req.body || {});
    res.json({ success: true, data });
  },

  async verifyCheckout(req, res) {
    const data = await paymentsService.verifyCheckout(req.user, req.body || {});
    res.json({ success: true, data });
  },

  async webhook(req, res) {
    const data = await paymentsService.handleWebhook({
      rawBody: req.rawBody,
      signatureHeader: req.headers['x-razorpay-signature'],
      eventIdHeader: req.headers['x-razorpay-event-id'],
      parsedBody: req.body,
    });
    res.json({ success: true, data });
  },

  async listMyPayments(req, res) {
    const items = await paymentsService.listForUser(req.user.id);
    res.json({ success: true, data: items });
  },

  async receipt(req, res) {
    const data = await paymentsService.getReceipt(req.params.id, req.user);
    res.json({ success: true, data });
  },

  async adminList(req, res) {
    const items = await paymentsService.adminListOrders(req.query);
    res.json({ success: true, data: items });
  },

  async adminRefund(req, res) {
    const order = await paymentsService.adminRefundOrder(
      req.user,
      req.params.id,
      req.body || {},
    );
    res.json({ success: true, data: { order } });
  },
};
