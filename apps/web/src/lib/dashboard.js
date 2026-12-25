import { PUBLIC_REGISTRATION_ROLES, ROLE_PRIORITY, ROLES } from '@uniihub/shared';

const DASHBOARD_PATHS = {
  [ROLES.ADMIN]: '/dashboard/admin',
  [ROLES.BROKER]: '/dashboard/broker',
  [ROLES.OWNER]: '/dashboard/owner',
  [ROLES.USER]: '/dashboard/user',
};

export function homeDashboardFor(user) {
  const role = ROLE_PRIORITY.find((r) => user?.roles?.includes(r));
  return DASHBOARD_PATHS[role] || '/';
}

export function sellerBasePathFor(user) {
  if (user?.roles?.includes(ROLES.BROKER)) return '/dashboard/broker';
  if (user?.roles?.includes(ROLES.OWNER)) return '/dashboard/owner';
  return '/dashboard';
}

export function needsPreferenceOnboarding(user) {
  if (!user) return false;
  const hasPublicRole = user.roles?.some((r) => PUBLIC_REGISTRATION_ROLES.includes(r));
  return Boolean(hasPublicRole && !user.preferences?.completedAt);
}
