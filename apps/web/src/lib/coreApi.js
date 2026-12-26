import { api } from './apiClient.js';

export const filesApi = {
  upload(file, category) {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('category', category);
    return api.upload('/files/upload', fd);
  },
  getPrivateLink: (fileId) => api.post(`/files/private/${fileId}/link`, {}),
  moderate: (fileId, status, note = '') =>
    api.patch(`/files/${fileId}/moderation`, { status, note }),
};

export const verificationApi = {
  submitIdentity: (fileId) => api.post('/verification/identity', { fileId }),
  adminListIdentity: (status = 'pending') => api.get('/verification/admin/identity', { status }),
  adminReviewIdentity: (userId, status, note = '') =>
    api.patch(`/verification/admin/users/${userId}/identity`, { status, note }),
  adminReviewMobile: (userId, mobileVerified, note = '') =>
    api.patch(`/verification/admin/users/${userId}/mobile`, { mobileVerified, note }),
};

export const leadsApi = {
  listMine: () => api.get('/leads/mine'),
  listReceived: (propertyId) => api.get('/leads/received', propertyId ? { propertyId } : undefined),
  respond: (leadId, payload) => api.patch(`/leads/${leadId}/respond`, payload),
};

export const notificationsApi = {
  list: () => api.get('/notifications'),
  markRead: (id) => api.patch(`/notifications/${id}/read`, {}),
  markAllRead: () => api.post('/notifications/read-all', {}),
};

export const adminUsersApi = {
  list: () => api.get('/users'),
  setBlocked: (userId, isBlocked, reason = '') =>
    api.patch(`/users/${userId}/block`, { isBlocked, reason }),
};

export const auditApi = {
  list: (filters) => api.get('/audit', filters),
};

export const plansApi = {
  getConfig: () => api.get('/plans/config'),
  checkCrmAccess: () => api.get('/plans/crm-access'),
  adminListSellers: () => api.get('/plans/admin/sellers'),
  adminAssignPlan: (userId, payload) => api.patch(`/plans/admin/users/${userId}`, payload),
};

export const paymentsApi = {
  getPricing: () => api.get('/payments/pricing'),
  createOrder: (payload) => api.post('/payments/orders', payload),
  devSimulate: (razorpayOrderId) => api.post('/payments/dev-simulate', { razorpayOrderId }),
  verifyCheckout: (payload) => api.post('/payments/verify', payload),
  listMine: () => api.get('/payments/my'),
  getReceipt: (orderId) => api.get(`/payments/${orderId}/receipt`),
  adminListOrders: (query) => api.get('/payments/admin/orders', query),
  adminRefundOrder: (orderId, payload) =>
    api.post(`/payments/admin/orders/${orderId}/refund`, payload),
};

export const crmApi = {
  overview: () => api.get('/crm/overview'),
  listLeads: (query) => api.get('/crm/leads', query),
  updateLead: (id, payload) => api.patch(`/crm/leads/${id}`, payload),
  setCustomStages: (customStages) => api.put('/crm/custom-stages', { customStages }),
  listCustomers: (query) => api.get('/crm/customers', query),
  createCustomer: (payload) => api.post('/crm/customers', payload),
  addCustomerNote: (id, note) => api.post(`/crm/customers/${id}/notes`, { note }),
  listReminders: () => api.get('/crm/reminders'),
  createReminder: (payload) => api.post('/crm/reminders', payload),
  updateReminderStatus: (id, status) => api.patch(`/crm/reminders/${id}`, { status }),
  listVisits: () => api.get('/crm/visits'),
  updateVisit: (leadId, payload) => api.patch(`/crm/visits/${leadId}`, payload),
  analytics: () => api.get('/crm/analytics'),
};
