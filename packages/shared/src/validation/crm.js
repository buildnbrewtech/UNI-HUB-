import { CRM_LEAD_STAGES, CRM_VISIT_STATUSES } from '../constants/crm.js';
import { VISIT_SLOTS } from '../constants/property.js';
import { normalizePhone } from './auth.js';
import { detectContactDetails } from './contactGuard.js';

export function validateCrmLeadUpdate(input = {}) {
  const errors = {};
  if (input.stage !== undefined && !CRM_LEAD_STAGES.includes(input.stage)) {
    errors.stage = `stage must be one of: ${CRM_LEAD_STAGES.join(', ')}`;
  }
  if (input.customStage !== undefined && String(input.customStage).trim().length > 60) {
    errors.customStage = 'Custom stage must be 60 characters or fewer';
  }
  if (input.note !== undefined) {
    const note = String(input.note).trim();
    if (!note || note.length > 1000) {
      errors.note = 'Note must be 1 to 1000 characters';
    }
  }
  return errors;
}

export function validateCrmCustomer(input = {}, { partial = false } = {}) {
  const errors = {};
  if (!partial || input.name !== undefined) {
    const name = String(input.name || '').trim();
    if (name.length < 2 || name.length > 120) {
      errors.name = 'Customer name must be 2 to 120 characters';
    }
  }
  if (input.phone !== undefined && input.phone !== '') {
    if (!normalizePhone(input.phone)) {
      errors.phone = 'Enter a valid 10-digit Indian mobile number';
    }
  }
  if (input.email !== undefined && input.email !== '') {
    const email = String(input.email).trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = 'Enter a valid email address';
    }
  }
  if (input.note !== undefined && input.note !== '') {
    if (String(input.note).trim().length > 1000) {
      errors.note = 'Note must be 1000 characters or fewer';
    }
  }
  return errors;
}

export function validateCrmReminder(input = {}) {
  const errors = {};
  const title = String(input.title || '').trim();
  if (title.length < 3 || title.length > 160) {
    errors.title = 'Reminder title must be 3 to 160 characters';
  }
  if (!input.dueAt || !Number.isFinite(new Date(input.dueAt).getTime())) {
    errors.dueAt = 'Valid due date and time is required';
  }
  if (input.note !== undefined && String(input.note).trim().length > 500) {
    errors.note = 'Note must be 500 characters or fewer';
  }
  return errors;
}

export function validateCrmVisitSchedule(input = {}, { contactUnlocked = false } = {}) {
  const errors = {};
  if (input.visitStatus !== undefined && !CRM_VISIT_STATUSES.includes(input.visitStatus)) {
    errors.visitStatus = `visitStatus must be one of: ${CRM_VISIT_STATUSES.join(', ')}`;
  }
  if (input.preferredVisitDate !== undefined && input.preferredVisitDate !== '') {
    if (!Number.isFinite(new Date(input.preferredVisitDate).getTime())) {
      errors.preferredVisitDate = 'Valid visit date/time is required';
    }
  }
  if (
    input.preferredVisitSlot !== undefined &&
    input.preferredVisitSlot !== '' &&
    !VISIT_SLOTS.includes(input.preferredVisitSlot)
  ) {
    errors.preferredVisitSlot = `preferredVisitSlot must be one of: ${VISIT_SLOTS.join(', ')}`;
  }
  if (input.note !== undefined && input.note !== '') {
    const note = String(input.note).trim();
    if (note.length > 500) {
      errors.note = 'Note must be 500 characters or fewer';
    } else if (!contactUnlocked) {
      const violation = detectContactDetails(note);
      if (violation) errors.note = violation;
    }
  }
  return errors;
}
