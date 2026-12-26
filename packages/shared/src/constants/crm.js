export const CRM_LEAD_STAGES = Object.freeze([
  'new',
  'contacted',
  'interested',
  'site_visit_scheduled',
  'site_visit_done',
  'negotiation',
  'converted',
  'lost',
]);

export const CRM_VISIT_STATUSES = Object.freeze([
  'none',
  'requested',
  'confirmed',
  'rescheduled',
  'declined',
  'completed',
  'cancelled',
]);

export const CRM_REMINDER_STATUSES = Object.freeze({
  PENDING: 'pending',
  COMPLETED: 'completed',
  OVERDUE: 'overdue',
});

export const CRM_FREE_DEFAULTS = Object.freeze({
  maxMonthlyLeads: 25,
  maxCustomers: 20,
  maxActiveReminders: 15,
});
