import { api } from '../../../lib/apiClient.js';

export const plotMapApi = {
  geocode: (q) => api.get('/layouts/geocode', { q }),
  listPublic: (filters) => api.get('/layouts', filters),
  listMine: () => api.get('/layouts/mine'),
  requestLayout: (data) => api.post('/layouts', data),
  updatePrivateLayout: (id, data) => api.patch(`/layouts/${id}`, data),
  deletePrivateLayout: (id) => api.delete(`/layouts/${id}`),
  sellerUpdateGeometry: (id, payload) => api.patch(`/layouts/${id}/seller-geometry`, payload),
  sellerAddPlot: (id, payload) => api.post(`/layouts/${id}/seller-plots`, payload),
  sellerUpdatePlot: (id, plotId, payload) =>
    api.patch(`/layouts/${id}/seller-plots/${plotId}`, payload),
  sellerDeletePlot: (id, plotId) => api.delete(`/layouts/${id}/seller-plots/${plotId}`),
  manageClientPreview: (id, payload) => api.post(`/layouts/${id}/client-preview`, payload),
  getByClientPreviewToken: (token) => api.get(`/layouts/client-preview/${token}`),
  submitDraft: (id, payload = {}) => api.post(`/layouts/${id}/submit`, payload),
  saveRevision: (id, payload) => api.post(`/layouts/${id}/revisions`, payload),
  adminDecideRevision: (id, payload) => api.post(`/layouts/${id}/revisions/decide`, payload),
  providerReview: (id, payload) => api.post(`/layouts/${id}/provider-review`, payload),
  get: (id, filters) => api.get(`/layouts/${id}`, filters),
  getByShareSlug: (slug, filters) => api.get(`/layouts/share/${slug}`, filters),
  withdrawConsent: (id) => api.post(`/layouts/${id}/withdraw-consent`, {}),

  requestHold: (layoutId, plotId, note = '') =>
    api.post(`/layouts/${layoutId}/plots/${plotId}/hold-request`, { note }),
  placeHold: (layoutId, plotId, payload = {}) =>
    api.post(`/layouts/${layoutId}/plots/${plotId}/hold`, payload),
  releaseHold: (layoutId, plotId) => api.delete(`/layouts/${layoutId}/plots/${plotId}/hold`),

  sendEnquiry: (layoutId, data) => api.post(`/layouts/${layoutId}/enquiries`, data),

  adminListQueue: (status = 'pending') => api.get('/layouts/admin/queue', { status }),
  adminDecide: (layoutId, payload) => api.patch(`/layouts/${layoutId}/status`, payload),
  adminUpdateGeometry: (layoutId, payload) =>
    api.patch(`/layouts/${layoutId}/mapping-geometry`, payload),
  adminUpdateWorkflow: (layoutId, payload) =>
    api.patch(`/layouts/${layoutId}/mapping-workflow`, payload),
  adminAddPlot: (layoutId, payload) => api.post(`/layouts/${layoutId}/plots`, payload),
  adminUpdatePlot: (layoutId, plotId, payload) =>
    api.patch(`/layouts/${layoutId}/plots/${plotId}`, payload),
  adminDeletePlot: (layoutId, plotId) => api.delete(`/layouts/${layoutId}/plots/${plotId}`),
};
