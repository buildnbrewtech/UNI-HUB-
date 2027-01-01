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
  createLead: (payload) => api.post('/crm/leads', payload),
  updateLead: (id, payload) => api.patch(`/crm/leads/${id}`, payload),
  setCustomStages: (customStages) => api.put('/crm/custom-stages', { customStages }),
  listCustomers: (query) => api.get('/crm/customers', query),
  createCustomer: (payload) => api.post('/crm/customers', payload),
  addCustomerNote: (id, note) => api.post(`/crm/customers/${id}/notes`, { note }),
  listReminders: () => api.get('/crm/reminders'),
  createReminder: (payload) => api.post('/crm/reminders', payload),
  updateReminderStatus: (id, statusOrPayload) =>
    api.patch(
      `/crm/reminders/${id}`,
      typeof statusOrPayload === 'string' ? { status: statusOrPayload } : statusOrPayload,
    ),
  listPaymentReminders: () => api.get('/crm/payment-reminders'),
  createPaymentReminder: (payload) => api.post('/crm/payment-reminders', payload),
  updatePaymentReminder: (id, payload) => api.patch(`/crm/payment-reminders/${id}`, payload),
  deletePaymentReminder: (id) => api.delete(`/crm/payment-reminders/${id}`),
  listVisits: () => api.get('/crm/visits'),
  updateVisit: (leadId, payload) => api.patch(`/crm/visits/${leadId}`, payload),
  analytics: () => api.get('/crm/analytics'),
};

export const adminDashboardApi = {
  overview: () => api.get('/admin/overview'),
  listUsers: (query) => api.get('/admin/users', query),
  getUserDetails: (id) => api.get(`/admin/users/${id}`),
  updateUser: (id, payload) => api.patch(`/admin/users/${id}`, payload),
  listProviders: (query) => api.get('/admin/providers', query),
  requestAdditionalDocs: (id, note) => api.post(`/admin/providers/${id}/request-docs`, { note }),
  listPlans: () => api.get('/admin/plans'),
  createPlan: (payload) => api.post('/admin/plans', payload),
  updatePlan: (id, payload) => api.patch(`/admin/plans/${id}`, payload),
  archivePlan: (id) => api.delete(`/admin/plans/${id}`),
  financeSummary: (query) => api.get('/admin/finance/summary', query),
  listPromotions: () => api.get('/admin/promotions'),
  createPromotion: (payload) => api.post('/admin/promotions', payload),
  updatePromotion: (id, payload) => api.patch(`/admin/promotions/${id}`, payload),
  deletePromotion: (id) => api.delete(`/admin/promotions/${id}`),
  listTickets: (query) => api.get('/admin/tickets', query),
  createTicket: (payload) => api.post('/admin/tickets', payload),
  updateTicket: (id, payload) => api.patch(`/admin/tickets/${id}`, payload),
  addTicketNote: (id, note) => api.post(`/admin/tickets/${id}/notes`, { note }),
  listStaff: () => api.get('/admin/staff'),
  createStaff: (payload) => api.post('/admin/staff', payload),
  assignRole: (userId, adminRole) => api.patch(`/admin/staff/${userId}/role`, { adminRole }),
  getSettings: () => api.get('/admin/settings'),
  updateSettings: (payload) => api.patch('/admin/settings', payload),
  listServices: () => api.get('/admin/services'),
  updateService: (key, payload) => api.patch(`/admin/services/${key}`, payload),
};
