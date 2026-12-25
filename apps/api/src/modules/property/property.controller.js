import { propertyService } from './property.service.js';

export const propertyController = {
  async create(req, res) {
    const property = await propertyService.create(req.user, req.body);
    res.status(201).json({ success: true, data: property });
  },

  async listPublic(req, res) {
    const result = await propertyService.listPublic(req.query);
    res.json({ success: true, data: result });
  },

  async getById(req, res) {
    const property = await propertyService.getById(req.params.id, req.user);
    res.json({ success: true, data: property });
  },

  async listMine(req, res) {
    const items = await propertyService.listByOwner(req.user);
    res.json({ success: true, data: items });
  },

  async listPending(req, res) {
    const items = await propertyService.listPending();
    res.json({ success: true, data: items });
  },

  async update(req, res) {
    const property = await propertyService.update(req.params.id, req.user, req.body);
    res.json({ success: true, data: property });
  },

  async setStatus(req, res) {
    const property = await propertyService.setStatus(req.params.id, req.user, req.body.status);
    res.json({ success: true, data: property });
  },
};
