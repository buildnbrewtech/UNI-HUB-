import { api } from '../../../lib/apiClient.js';

export const plotMapApi = {
  listPublic: (filters) => api.get('/layouts', filters),
  listMine: () => api.get('/layouts/mine'),
  requestLayout: (data) => api.post('/layouts', data),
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
  adminAddPlot: (layoutId, payload) => api.post(`/layouts/${layoutId}/plots`, payload),
  adminUpdatePlot: (layoutId, plotId, payload) =>
    api.patch(`/layouts/${layoutId}/plots/${plotId}`, payload),
  adminDeletePlot: (layoutId, plotId) => api.delete(`/layouts/${layoutId}/plots/${plotId}`),
};
