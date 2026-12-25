import { PUBLIC_REGISTRATION_ROLES } from '../constants/roles.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Every validator returns an object of field errors.
 * An empty object means the input is valid.
 */
export function validateRegister(input = {}) {
  const errors = {};
  const { name, email, password, role } = input;

  if (!name || String(name).trim().length < 2) {
    errors.name = 'Name must be at least 2 characters';
  }
  if (!email || !EMAIL_RE.test(String(email).trim())) {
    errors.email = 'A valid email is required';
  }
  if (!password || String(password).length < 8) {
    errors.password = 'Password must be at least 8 characters';
  }
  if (!PUBLIC_REGISTRATION_ROLES.includes(role)) {
    errors.role = `Role must be one of: ${PUBLIC_REGISTRATION_ROLES.join(', ')}`;
  }
  return errors;
}

export function validateLogin(input = {}) {
  const errors = {};
  if (!input.email || !EMAIL_RE.test(String(input.email).trim())) {
    errors.email = 'A valid email is required';
  }
  if (!input.password) {
    errors.password = 'Password is required';
  }
  return errors;
}
