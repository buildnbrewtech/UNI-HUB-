import { crmService } from './crm.service.js';

export const crmController = {
  async overview(req, res) {
    const data = await crmService.getOverview(req.user);
    res.json({ success: true, data });
  },
  async listLeads(req, res) {
    const data = await crmService.listLeads(req.user, req.query);
    res.json({ success: true, data });
  },
  async updateLead(req, res) {
    const lead = await crmService.updateLead(req.user, req.params.id, req.body || {});
    res.json({ success: true, data: { lead } });
  },
  async setCustomStages(req, res) {
    const customStages = await crmService.setCustomStages(req.user, req.body?.customStages);
    res.json({ success: true, data: { customStages } });
  },
  async listCustomers(req, res) {
    const customers = await crmService.listCustomers(req.user, req.query);
    res.json({ success: true, data: { customers } });
  },
  async createCustomer(req, res) {
    const customer = await crmService.createCustomer(req.user, req.body || {});
    res.status(201).json({ success: true, data: { customer } });
  },
  async addCustomerNote(req, res) {
    const customer = await crmService.addCustomerNote(req.user, req.params.id, req.body?.note);
    res.json({ success: true, data: { customer } });
  },
  async listReminders(req, res) {
    const reminders = await crmService.listReminders(req.user);
    res.json({ success: true, data: { reminders } });
  },
  async createReminder(req, res) {
    const reminder = await crmService.createReminder(req.user, req.body || {});
    res.status(201).json({ success: true, data: { reminder } });
  },
  async updateReminderStatus(req, res) {
    const reminder = await crmService.updateReminderStatus(
      req.user,
      req.params.id,
      req.body?.status,
    );
    res.json({ success: true, data: { reminder } });
  },
  async listVisits(req, res) {
    const visits = await crmService.listSiteVisits(req.user);
    res.json({ success: true, data: { visits } });
  },
  async updateVisit(req, res) {
    const visit = await crmService.updateSiteVisit(req.user, req.params.leadId, req.body || {});
    res.json({ success: true, data: { visit } });
  },
  async analytics(req, res) {
    const analytics = await crmService.getAdvancedAnalytics(req.user);
    res.json({ success: true, data: analytics });
  },
};
