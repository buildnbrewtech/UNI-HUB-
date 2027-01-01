import { adminService } from './admin.service.js';

export const adminController = {
  async getOverview(req, res) {
    const data = await adminService.getOverview(req.user);
    res.json({ success: true, data });
  },

  async listUsers(req, res) {
    const data = await adminService.listUsers(req.query);
    res.json({ success: true, data });
  },

  async getUserDetails(req, res) {
    const data = await adminService.getUserDetails(req.params.id);
    res.json({ success: true, data });
  },

  async updateUser(req, res) {
    const data = await adminService.updateUserByAdmin(req.user, req.params.id, req.body || {});
    res.json({ success: true, data });
  },

  async listProviders(req, res) {
    const data = await adminService.listProviders(req.query);
    res.json({ success: true, data });
  },

  async requestAdditionalDocs(req, res) {
    const data = await adminService.requestAdditionalDocs(req.user, req.params.id, req.body || {});
    res.json({ success: true, data });
  },

  async listPlans(_req, res) {
    const data = await adminService.listPlans();
    res.json({ success: true, data });
  },

  async createPlan(req, res) {
    const data = await adminService.createPlan(req.user, req.body || {});
    res.status(201).json({ success: true, data });
  },

  async updatePlan(req, res) {
    const data = await adminService.updatePlan(req.user, req.params.id, req.body || {});
    res.json({ success: true, data });
  },

  async archivePlan(req, res) {
    const data = await adminService.archivePlan(req.user, req.params.id);
    res.json({ success: true, data });
  },

  async getFinanceSummary(req, res) {
    const data = await adminService.getFinanceSummary(req.query);
    res.json({ success: true, data });
  },

  async listPromotions(_req, res) {
    const data = await adminService.listPromotions();
    res.json({ success: true, data });
  },

  async createPromotion(req, res) {
    const data = await adminService.createPromotion(req.user, req.body || {});
    res.status(201).json({ success: true, data });
  },

  async updatePromotion(req, res) {
    const data = await adminService.updatePromotion(req.user, req.params.id, req.body || {});
    res.json({ success: true, data });
  },

  async deletePromotion(req, res) {
    const data = await adminService.deletePromotion(req.user, req.params.id);
    res.json({ success: true, data });
  },

  async listTickets(req, res) {
    const data = await adminService.listTickets(req.query);
    res.json({ success: true, data });
  },

  async createTicket(req, res) {
    const data = await adminService.createTicket(req.user, req.body || {});
    res.status(201).json({ success: true, data });
  },

  async updateTicket(req, res) {
    const data = await adminService.updateTicket(req.user, req.params.id, req.body || {});
    res.json({ success: true, data });
  },

  async addTicketNote(req, res) {
    const data = await adminService.addTicketNote(req.user, req.params.id, req.body || {});
    res.json({ success: true, data });
  },

  async listStaff(_req, res) {
    const staff = await adminService.listAdminStaff();
    res.json({ success: true, data: staff });
  },

  async createStaff(req, res) {
    const staff = await adminService.createAdminStaff(req.user, req.body || {});
    res.status(201).json({ success: true, data: staff });
  },

  async assignRole(req, res) {
    const updated = await adminService.assignAdminRole(req.user, req.params.userId, req.body || {});
    res.json({ success: true, data: updated });
  },

  async getSettings(_req, res) {
    const data = await adminService.getSettings();
    res.json({ success: true, data });
  },

  async updateSettings(req, res) {
    const data = await adminService.updateSettings(req.user, req.body || {});
    res.json({ success: true, data });
  },

  async listServices(_req, res) {
    const data = await adminService.listServices();
    res.json({ success: true, data });
  },

  async updateService(req, res) {
    const data = await adminService.updateService(req.user, req.params.key, req.body || {});
    res.json({ success: true, data });
  },
};
