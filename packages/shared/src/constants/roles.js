export const ROLES = Object.freeze({
  USER: 'user',
  BROKER: 'broker',
  ADMIN: 'admin',
});

export const ALL_ROLES = Object.values(ROLES);

// Roles a person may choose during public registration. Admin is never allowed.
export const PUBLIC_REGISTRATION_ROLES = [ROLES.USER, ROLES.BROKER];

// Used to pick the "main" dashboard when a person has several roles.
export const ROLE_PRIORITY = [ROLES.ADMIN, ROLES.BROKER, ROLES.USER];
