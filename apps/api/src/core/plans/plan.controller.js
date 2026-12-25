import { plansService } from './plan.service.js';

export const plansController = {
  config(req, res) {
    res.json({ success: true, data: plansService.getSharedConfig() });
  },

  crmAccessCheck(req, res) {
    plansService.assertSellerFeature(req.user, 'crmAccess', 'CRM workspace');
    res.json({
      success: true,
      data: { crmAccess: true, status: 'coming_soon' },
    });
  },

  async adminListSellers(req, res) {
    const sellers = await plansService.adminListSellers();
    res.json({ success: true, data: sellers });
  },

  async adminAssignPlan(req, res) {
    const user = await plansService.adminAssignPlan(
      req.user,
      req.params.userId,
      req.body || {},
    );
    res.json({ success: true, data: { user } });
  },
};
