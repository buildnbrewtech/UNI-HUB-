import { api } from '../../lib/apiClient.js';

export const propertyApi = {
  list: (filters) => api.get('/properties', filters),
  get: (id) => api.get(`/properties/${id}`),
  listMine: () => api.get('/properties/mine'),
  create: (data) => api.post('/properties', data),
  update: (id, data) => api.patch(`/properties/${id}`, data),
  listPending: () => api.get('/properties/admin/pending'),
  setStatus: (id, status) => api.patch(`/properties/${id}/status`, { status }),
};
