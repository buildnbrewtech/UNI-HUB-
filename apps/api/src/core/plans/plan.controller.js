import { plansService } from './plan.service.js';

export const plansController = {
  async config(req, res) {
    const data = await plansService.getSharedConfig();
    res.json({ success: true, data });
  },

  async crmAccessCheck(req, res) {
    await plansService.assertSellerFeature(req.user, 'crmAccess', 'CRM workspace');
    res.json({
      success: true,
      data: { crmAccess: true, status: 'active' },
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
