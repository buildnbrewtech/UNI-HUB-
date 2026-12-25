import { ROLE_PRIORITY, ROLES } from '@uniihub/shared';

const DASHBOARD_PATHS = {
  [ROLES.ADMIN]: '/dashboard/admin',
  [ROLES.BROKER]: '/dashboard/broker',
  [ROLES.USER]: '/dashboard/user',
};

// The dashboard for the person's highest role.
export function homeDashboardFor(user) {
  const role = ROLE_PRIORITY.find((r) => user?.roles?.includes(r));
  return DASHBOARD_PATHS[role] || '/';
}

export function dashboardLinksFor(user) {
  return ROLE_PRIORITY.filter((r) => user?.roles?.includes(r)).map((r) => ({
    role: r,
    to: DASHBOARD_PATHS[r],
  }));
}
