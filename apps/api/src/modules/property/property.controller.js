import { propertyService } from './property.service.js';

export const propertyController = {
  async create(req, res) {
    const property = await propertyService.create(req.user, req.body);
    res.status(201).json({ success: true, data: property });
  },

  async update(req, res) {
    const property = await propertyService.update(req.params.id, req.user, req.body);
    res.json({ success: true, data: property });
  },

  async changeSellerStatus(req, res) {
    const property = await propertyService.changeSellerStatus(req.params.id, req.user, req.body);
    res.json({ success: true, data: property });
  },

  async withdrawConsent(req, res) {
    const property = await propertyService.withdrawConsent(req.params.id, req.user);
    res.json({ success: true, data: property });
  },

  async reconfirm(req, res) {
    const property = await propertyService.reconfirm(req.params.id, req.user);
    res.json({ success: true, data: property });
  },

  async listPublic(req, res) {
    const result = await propertyService.listPublic(req.query);
    res.json({ success: true, data: result });
  },

  async listMatches(req, res) {
    const items = await propertyService.listMatches(req.user);
    res.json({ success: true, data: items });
  },

  async compare(req, res) {
    const items = await propertyService.compare(req.query.ids);
    res.json({ success: true, data: items });
  },

  async getByShareSlug(req, res) {
    const property = await propertyService.getByShareSlug(req.params.slug, req.user);
    res.json({ success: true, data: property });
  },

  async getById(req, res) {
    const property = await propertyService.getById(req.params.id, req.user);
    res.json({ success: true, data: property });
  },

  async listMine(req, res) {
    const items = await propertyService.listByOwner(req.user, req.query);
    res.json({ success: true, data: items });
  },

  async sellerPlanUsage(req, res) {
    const data = await propertyService.getSellerPlanUsage(req.user);
    res.json({ success: true, data });
  },

  async sellerAnalytics(req, res) {
    const data = await propertyService.getSellerAnalytics(req.user);
    res.json({ success: true, data });
  },

  async listShortlist(req, res) {
    const items = await propertyService.listShortlist(req.user);
    res.json({ success: true, data: items });
  },

  async addShortlist(req, res) {
    const data = await propertyService.addShortlist(req.user, req.params.id);
    res.status(201).json({ success: true, data });
  },

  async removeShortlist(req, res) {
    const data = await propertyService.removeShortlist(req.user, req.params.id);
    res.json({ success: true, data });
  },

  async createLead(req, res) {
    const data = await propertyService.createLead(req.user, req.params.id, req.body);
    res.status(201).json({ success: true, data });
  },

  async createReport(req, res) {
    const data = await propertyService.createReport(req.user, req.params.id, req.body);
    res.status(201).json({ success: true, data });
  },

  async adminListQueue(req, res) {
    const items = await propertyService.adminListQueue(req.query);
    res.json({ success: true, data: items });
  },

  async adminDecide(req, res) {
    const property = await propertyService.adminDecide(req.params.id, req.user, req.body);
    res.json({ success: true, data: property });
  },

  async adminVerifyCheck(req, res) {
    const property = await propertyService.adminVerifyCheck(req.params.id, req.user, req.body || {});
    res.json({ success: true, data: property });
  },

  async adminExpireSweep(req, res) {
    const data = await propertyService.expireStaleListings(req.user);
    res.json({ success: true, data });
  },

  async adminListDuplicates(req, res) {
    const items = await propertyService.adminListDuplicates();
    res.json({ success: true, data: items });
  },

  async adminResolveDuplicate(req, res) {
    const property = await propertyService.adminResolveDuplicate(
      req.params.id,
      req.user,
      req.body || {},
    );
    res.json({ success: true, data: property });
  },

  async adminListReports(req, res) {
    const items = await propertyService.adminListReports(req.query);
    res.json({ success: true, data: items });
  },

  async adminResolveReport(req, res) {
    const report = await propertyService.adminResolveReport(
      req.params.reportId,
      req.user,
      req.body || {},
    );
    res.json({ success: true, data: report });
  },
};
