import { PUBLIC_REGISTRATION_ROLES, ROLES } from '../constants/roles.js';
import { PROPERTY_TYPES } from '../constants/property.js';
import {
  ALL_ACCOUNT_PERSONAS,
  ALL_OTP_PURPOSES,
  ALERT_FREQUENCIES,
  CONTACT_WINDOWS,
  FURNISHING_PREFERENCES,
  OWNER_PROVIDER_MODES,
  OWNER_TIMELINES,
  USER_INTENTS,
} from '../constants/preferences.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;
const OTP_RE = /^\d{6}$/;

/**
 * Normalizes an Indian mobile number (with optional +91 / 91 / spaces / dashes)
 * to a canonical 10-digit string, or returns '' if invalid.
 */
export function normalizePhone(raw) {
  if (raw === undefined || raw === null) return '';
  let digits = String(raw).replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return INDIAN_MOBILE_RE.test(digits) ? digits : '';
}

export function isValidEmail(value) {
  return Boolean(value) && EMAIL_RE.test(String(value).trim());
}

export function validateOtpSend(input = {}) {
  const errors = {};
  if (!normalizePhone(input.phone)) {
    errors.phone = 'Enter a valid 10-digit mobile number';
  }
  if (!ALL_OTP_PURPOSES.includes(input.purpose)) {
    errors.purpose = `Purpose must be one of: ${ALL_OTP_PURPOSES.join(', ')}`;
  }
  return errors;
}

export function validateOtpVerify(input = {}) {
  const errors = validateOtpSend(input);
  if (!input.otp || !OTP_RE.test(String(input.otp).trim())) {
    errors.otp = 'Enter the 6-digit OTP';
  }
  return errors;
}

export function validateRegister(input = {}) {
  const errors = {};
  const { name, email, phone, password, role, persona, phoneVerificationToken } = input;

  if (!name || String(name).trim().length < 2 || String(name).trim().length > 100) {
    errors.name = 'Name must be between 2 and 100 characters';
  }
  if (!isValidEmail(email)) {
    errors.email = 'A valid email is required';
  }
  if (!normalizePhone(phone)) {
    errors.phone = 'A valid 10-digit mobile number is required';
  }
  if (!password || String(password).length < 8 || String(password).length > 128) {
    errors.password = 'Password must be at least 8 characters';
  }
  if (!PUBLIC_REGISTRATION_ROLES.includes(role)) {
    errors.role = `Role must be one of: ${PUBLIC_REGISTRATION_ROLES.join(', ')}`;
  }
  if (persona !== undefined && persona !== null && persona !== '' && !ALL_ACCOUNT_PERSONAS.includes(persona)) {
    errors.persona = `Account type must be one of: ${ALL_ACCOUNT_PERSONAS.join(', ')}`;
  }
  if (!phoneVerificationToken || typeof phoneVerificationToken !== 'string') {
    errors.phone = errors.phone || 'Verify your mobile number with OTP first';
  }
  return errors;
}

export function validateLogin(input = {}) {
  const errors = {};
  const rawId = input.identifier ?? input.email ?? input.phone ?? '';
  const trimmed = String(rawId).trim();

  if (!trimmed || (!isValidEmail(trimmed) && !normalizePhone(trimmed))) {
    errors.identifier = 'Enter a valid email or 10-digit mobile number';
  }
  if (!input.password) {
    errors.password = 'Password is required';
  }
  return errors;
}

export function validatePasswordReset(input = {}) {
  const errors = {};
  if (!normalizePhone(input.phone)) {
    errors.phone = 'Enter a valid 10-digit mobile number';
  }
  if (!input.verificationToken || typeof input.verificationToken !== 'string') {
    errors.otp = 'Verify your mobile OTP first';
  }
  if (!input.newPassword || String(input.newPassword).length < 8 || String(input.newPassword).length > 128) {
    errors.newPassword = 'New password must be at least 8 characters';
  }
  return errors;
}

export function validateProfileUpdate(input = {}) {
  const errors = {};
  if (input.name !== undefined) {
    const len = String(input.name).trim().length;
    if (len < 2 || len > 100) errors.name = 'Name must be between 2 and 100 characters';
  }
  if (input.email !== undefined && !isValidEmail(input.email)) {
    errors.email = 'A valid email is required';
  }
  if (input.city !== undefined && String(input.city).trim().length > 80) {
    errors.city = 'City must be 80 characters or fewer';
  }
  if (input.bio !== undefined && String(input.bio).trim().length > 500) {
    errors.bio = 'Bio must be 500 characters or fewer';
  }
  if (input.phone !== undefined && !normalizePhone(input.phone)) {
    errors.phone = 'Enter a valid 10-digit mobile number';
  }
  return errors;
}

function isStringList(val, maxItems = 20, maxLen = 80) {
  return (
    Array.isArray(val) &&
    val.length <= maxItems &&
    val.every((item) => typeof item === 'string' && item.trim().length <= maxLen)
  );
}

function isValidTypeSubset(val) {
  return Array.isArray(val) && val.every((t) => PROPERTY_TYPES.includes(t));
}

export function validatePreferences(input = {}, userRoles = []) {
  const errors = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { preferences: 'Preferences must be an object' };
  }

  if (input.user !== undefined) {
    if (!userRoles.includes(ROLES.USER)) {
      errors.user = 'User preferences are only available for user accounts';
    } else {
      const u = input.user || {};
      if (u.intent !== undefined && !USER_INTENTS.includes(u.intent)) {
        errors['user.intent'] = `Intent must be one of: ${USER_INTENTS.join(', ')}`;
      }
      if (u.preferredCities !== undefined && !isStringList(u.preferredCities)) {
        errors['user.preferredCities'] = 'Preferred cities must be a list of city names';
      }
      if (u.preferredLocalities !== undefined && !isStringList(u.preferredLocalities)) {
        errors['user.preferredLocalities'] = 'Preferred areas must be a list of area names';
      }
      if (u.propertyTypes !== undefined && !isValidTypeSubset(u.propertyTypes)) {
        errors['user.propertyTypes'] = 'Select valid property types';
      }
      if (u.budgetMin !== undefined && u.budgetMin !== null && u.budgetMin !== '') {
        if (!Number.isFinite(Number(u.budgetMin)) || Number(u.budgetMin) < 0) {
          errors['user.budgetMin'] = 'Minimum budget must be 0 or more';
        }
      }
      if (u.budgetMax !== undefined && u.budgetMax !== null && u.budgetMax !== '') {
        if (!Number.isFinite(Number(u.budgetMax)) || Number(u.budgetMax) < 0) {
          errors['user.budgetMax'] = 'Maximum budget must be 0 or more';
        } else if (
          u.budgetMin !== undefined &&
          u.budgetMin !== null &&
          u.budgetMin !== '' &&
          Number(u.budgetMax) < Number(u.budgetMin)
        ) {
          errors['user.budgetMax'] = 'Maximum budget must be greater than or equal to minimum budget';
        }
      }
      if (u.furnishing !== undefined && !FURNISHING_PREFERENCES.includes(u.furnishing)) {
        errors['user.furnishing'] = 'Invalid furnishing preference';
      }
      if (u.alertFrequency !== undefined && !ALERT_FREQUENCIES.includes(u.alertFrequency)) {
        errors['user.alertFrequency'] = 'Invalid alert frequency';
      }
    }
  }

  if (input.owner !== undefined) {
    if (!userRoles.includes(ROLES.OWNER)) {
      errors.owner = 'Owner preferences are only available for owner accounts';
    } else {
      const o = input.owner || {};
      if (o.propertyTypes !== undefined && !isValidTypeSubset(o.propertyTypes)) {
        errors['owner.propertyTypes'] = 'Select valid property types';
      }
      if (o.cities !== undefined && !isStringList(o.cities)) {
        errors['owner.cities'] = 'Cities must be a list of city names';
      }
      if (o.timeline !== undefined && !OWNER_TIMELINES.includes(o.timeline)) {
        errors['owner.timeline'] = 'Invalid timeline option';
      }
      if (o.providerMode !== undefined && !OWNER_PROVIDER_MODES.includes(o.providerMode)) {
        errors['owner.providerMode'] = 'Invalid listing focus option';
      }
      if (o.preferredContactWindow !== undefined && !CONTACT_WINDOWS.includes(o.preferredContactWindow)) {
        errors['owner.preferredContactWindow'] = 'Invalid contact window';
      }
    }
  }

  if (input.broker !== undefined) {
    if (!userRoles.includes(ROLES.BROKER)) {
      errors.broker = 'Broker preferences are only available for broker accounts';
    } else {
      const b = input.broker || {};
      if (b.agencyName !== undefined && String(b.agencyName).trim().length > 120) {
        errors['broker.agencyName'] = 'Agency name must be 120 characters or fewer';
      }
      if (b.reraNumber !== undefined && String(b.reraNumber).trim().length > 60) {
        errors['broker.reraNumber'] = 'RERA number must be 60 characters or fewer';
      }
      if (b.operatingCities !== undefined && !isStringList(b.operatingCities)) {
        errors['broker.operatingCities'] = 'Operating cities must be a list of city names';
      }
      if (b.operatingLocalities !== undefined && !isStringList(b.operatingLocalities)) {
        errors['broker.operatingLocalities'] = 'Operating areas must be a list of area names';
      }
      if (b.specializations !== undefined && !isValidTypeSubset(b.specializations)) {
        errors['broker.specializations'] = 'Select valid property specializations';
      }
      if (b.experienceYears !== undefined && b.experienceYears !== null && b.experienceYears !== '') {
        const yrs = Number(b.experienceYears);
        if (!Number.isFinite(yrs) || yrs < 0 || yrs > 80) {
          errors['broker.experienceYears'] = 'Experience years must be between 0 and 80';
        }
      }
    }
  }

  return errors;
}
