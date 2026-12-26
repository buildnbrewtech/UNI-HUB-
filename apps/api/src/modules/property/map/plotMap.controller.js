import { asyncHandler } from '../../../utils/asyncHandler.js';
import { plotMapService } from './plotMap.service.js';

export const plotMapController = {
  listPublic: asyncHandler(async (req, res) => {
    const layouts = await plotMapService.listPublic(req.query);
    res.json({ success: true, data: { layouts } });
  }),

  listMine: asyncHandler(async (req, res) => {
    const layouts = await plotMapService.listMine(req.user);
    res.json({ success: true, data: { layouts } });
  }),

  requestLayout: asyncHandler(async (req, res) => {
    const layout = await plotMapService.requestLayout(req.user, req.body);
    res.status(201).json({ success: true, data: { layout } });
  }),

  getById: asyncHandler(async (req, res) => {
    const layout = await plotMapService.getLayoutById(req.params.id, req.user, req.query);
    res.json({ success: true, data: { layout } });
  }),

  getByShareSlug: asyncHandler(async (req, res) => {
    const layout = await plotMapService.getByShareSlug(req.params.slug, req.user, req.query);
    res.json({ success: true, data: { layout } });
  }),

  withdrawConsent: asyncHandler(async (req, res) => {
    const layout = await plotMapService.withdrawConsent(req.user, req.params.id);
    res.json({ success: true, data: { layout } });
  }),

  requestPlotHold: asyncHandler(async (req, res) => {
    const layout = await plotMapService.requestPlotHold(
      req.user,
      req.params.id,
      req.params.plotId,
      req.body,
    );
    res.json({ success: true, data: { layout } });
  }),

  placeOrApproveHold: asyncHandler(async (req, res) => {
    const layout = await plotMapService.placeOrApproveHold(
      req.user,
      req.params.id,
      req.params.plotId,
      req.body,
    );
    res.json({ success: true, data: { layout } });
  }),

  releaseHold: asyncHandler(async (req, res) => {
    const layout = await plotMapService.releaseHold(req.user, req.params.id, req.params.plotId);
    res.json({ success: true, data: { layout } });
  }),

  sendEnquiry: asyncHandler(async (req, res) => {
    const lead = await plotMapService.sendEnquiry(req.user, req.params.id, req.body);
    res.status(201).json({ success: true, data: { lead } });
  }),

  adminListQueue: asyncHandler(async (req, res) => {
    const layouts = await plotMapService.adminListQueue(req.query.status);
    res.json({ success: true, data: { layouts } });
  }),

  adminDecideLayout: asyncHandler(async (req, res) => {
    const layout = await plotMapService.adminDecideLayout(req.user, req.params.id, req.body);
    res.json({ success: true, data: { layout } });
  }),

  adminAddPlot: asyncHandler(async (req, res) => {
    const layout = await plotMapService.adminAddPlot(req.user, req.params.id, req.body);
    res.status(201).json({ success: true, data: { layout } });
  }),

  adminUpdatePlot: asyncHandler(async (req, res) => {
    const layout = await plotMapService.adminUpdatePlot(
      req.user,
      req.params.id,
      req.params.plotId,
      req.body,
    );
    res.json({ success: true, data: { layout } });
  }),

  adminDeletePlot: asyncHandler(async (req, res) => {
    const layout = await plotMapService.adminDeletePlot(req.user, req.params.id, req.params.plotId);
    res.json({ success: true, data: { layout } });
  }),
};
