export const ROLES = Object.freeze({
  USER: 'user',
  OWNER: 'owner',
  BROKER: 'broker',
  ADMIN: 'admin',
});

export const ALL_ROLES = Object.values(ROLES);

// Roles a person may choose during public registration. Admin is never allowed.
export const PUBLIC_REGISTRATION_ROLES = [ROLES.USER, ROLES.OWNER, ROLES.BROKER];

// Roles allowed to list properties.
export const SELLER_ROLES = [ROLES.OWNER, ROLES.BROKER];

// Used to pick the primary dashboard when an account has several roles.
export const ROLE_PRIORITY = [ROLES.ADMIN, ROLES.BROKER, ROLES.OWNER, ROLES.USER];
