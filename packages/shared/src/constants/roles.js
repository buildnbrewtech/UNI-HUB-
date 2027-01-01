export const ROLES = Object.freeze({
  USER: 'user',
  OWNER: 'owner',
  BROKER: 'broker',
  ADMIN: 'admin',
  SUPER_ADMIN: 'super_admin',
  OPERATIONS_ADMIN: 'operations_admin',
  FINANCE_ADMIN: 'finance_admin',
  SUPPORT_ADMIN: 'support_admin',
  SERVICE_ADMIN: 'service_admin',
});

export const ADMIN_ROLES = Object.freeze({
  SUPER_ADMIN: ROLES.SUPER_ADMIN,
  OPERATIONS_ADMIN: ROLES.OPERATIONS_ADMIN,
  FINANCE_ADMIN: ROLES.FINANCE_ADMIN,
  SUPPORT_ADMIN: ROLES.SUPPORT_ADMIN,
  SERVICE_ADMIN: ROLES.SERVICE_ADMIN,
});

export const ALL_ADMIN_ROLES = [
  ROLES.ADMIN,
  ROLES.SUPER_ADMIN,
  ROLES.OPERATIONS_ADMIN,
  ROLES.FINANCE_ADMIN,
  ROLES.SUPPORT_ADMIN,
  ROLES.SERVICE_ADMIN,
];

export const ALL_ROLES = Object.values(ROLES);

// Roles a person may choose during public registration. Any admin role is never allowed.
export const PUBLIC_REGISTRATION_ROLES = [ROLES.USER, ROLES.OWNER, ROLES.BROKER];

// Roles allowed to list properties.
export const SELLER_ROLES = [ROLES.OWNER, ROLES.BROKER];

// Used to pick the primary dashboard when an account has several roles.
export const ROLE_PRIORITY = [
  ROLES.SUPER_ADMIN,
  ROLES.ADMIN,
  ROLES.OPERATIONS_ADMIN,
  ROLES.FINANCE_ADMIN,
  ROLES.SUPPORT_ADMIN,
  ROLES.BROKER,
  ROLES.OWNER,
  ROLES.USER,
];

export const ADMIN_SCOPE_MAP = Object.freeze({
  super_admin: [ROLES.SUPER_ADMIN, ROLES.ADMIN],
  overview: ALL_ADMIN_ROLES,
  operations: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.OPERATIONS_ADMIN],
  finance: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.FINANCE_ADMIN],
  support: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.OPERATIONS_ADMIN, ROLES.SUPPORT_ADMIN],
  service_ops: [ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.OPERATIONS_ADMIN, ROLES.SERVICE_ADMIN],
  audit: ALL_ADMIN_ROLES,
});

export function isAnyAdmin(user) {
  return Boolean(user?.roles?.some((r) => ALL_ADMIN_ROLES.includes(r)));
}

export function hasAdminScope(user, scope) {
  const allowed = ADMIN_SCOPE_MAP[scope] || [ROLES.SUPER_ADMIN, ROLES.ADMIN];
  return Boolean(user?.roles?.some((r) => allowed.includes(r)));
}
