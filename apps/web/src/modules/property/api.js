import { api } from '../../lib/apiClient.js';

export const propertyApi = {
  list: (filters) => api.get('/properties', filters),
  matches: () => api.get('/properties/matches'),
  compare: (ids) => api.get('/properties/compare', { ids: Array.isArray(ids) ? ids.join(',') : ids }),
  get: (id) => api.get(`/properties/${id}`),
  getByShareSlug: (slug) => api.get(`/properties/share/${slug}`),

  listMine: (status) => api.get('/properties/mine', status ? { status } : undefined),
  sellerPlanUsage: () => api.get('/properties/seller/plan-usage'),
  sellerAnalytics: () => api.get('/properties/seller/analytics'),
  create: (data) => api.post('/properties', data),
  update: (id, data) => api.patch(`/properties/${id}`, data),
  changeSellerStatus: (id, status) => api.patch(`/properties/${id}/seller-status`, { status }),
  reconfirm: (id) => api.post(`/properties/${id}/reconfirm`, {}),
  withdrawConsent: (id) => api.post(`/properties/${id}/withdraw-consent`, {}),

  listShortlist: () => api.get('/properties/shortlist'),
  addShortlist: (id) => api.post(`/properties/${id}/shortlist`, {}),
  removeShortlist: (id) => api.delete(`/properties/${id}/shortlist`),

  sendEnquiry: (id, data) => api.post(`/properties/${id}/enquiries`, data),
  reportListing: (id, data) => api.post(`/properties/${id}/reports`, data),

  adminListQueue: (status = 'pending') => api.get('/properties/admin/pending', { status }),
  adminDecide: (id, payload) => api.patch(`/properties/${id}/status`, payload),
  adminVerifyCheck: (id, payload) => api.patch(`/properties/${id}/verification`, payload),
  adminExpireSweep: () => api.post('/properties/admin/expire-sweep', {}),
  adminListDuplicates: () => api.get('/properties/admin/duplicates'),
  adminResolveDuplicate: (id, payload) => api.patch(`/properties/admin/duplicates/${id}`, payload),
  adminListReports: (status = 'open') => api.get('/properties/admin/reports', { status }),
  adminResolveReport: (reportId, payload) =>
    api.patch(`/properties/admin/reports/${reportId}`, payload),
};
