import { ALL_ADMIN_ROLES, PUBLIC_REGISTRATION_ROLES, ROLE_PRIORITY, ROLES } from '@uniihub/shared';

const DASHBOARD_PATHS = {
  [ROLES.SUPER_ADMIN]: '/dashboard/admin',
  [ROLES.ADMIN]: '/dashboard/admin',
  [ROLES.OPERATIONS_ADMIN]: '/dashboard/admin',
  [ROLES.FINANCE_ADMIN]: '/dashboard/admin',
  [ROLES.SUPPORT_ADMIN]: '/dashboard/admin',
  [ROLES.BROKER]: '/dashboard/broker',
  [ROLES.OWNER]: '/dashboard/owner',
  [ROLES.USER]: '/dashboard/user',
};

export function homeDashboardFor(user) {
  const role = ROLE_PRIORITY.find((r) => user?.roles?.includes(r));
  return DASHBOARD_PATHS[role] || '/';
}

export function isAnyAdminUser(user) {
  return Boolean(user?.roles?.some((r) => ALL_ADMIN_ROLES.includes(r)));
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

export function onboardingSkippedFor(user) {
  if (!user?.id || typeof sessionStorage === 'undefined') return false;
  return sessionStorage.getItem(`uniihub_onboarding_skipped_${user.id}`) === '1';
}

export function markOnboardingSkipped(user) {
  if (!user?.id || typeof sessionStorage === 'undefined') return;
  sessionStorage.setItem(`uniihub_onboarding_skipped_${user.id}`, '1');
}

export function nextOnboardingPath(user) {
  if (!user) return '/login';
  if (needsPreferenceOnboarding(user) && !onboardingSkippedFor(user)) {
    return '/dashboard/profile?onboarding=1';
  }
  return homeDashboardFor(user);
}

export function primaryPersonaLabel(user) {
  const roles = user?.roles || [];
  if (roles.includes(ROLES.SUPER_ADMIN) || roles.includes(ROLES.ADMIN)) return 'Super Admin';
  if (roles.includes(ROLES.OPERATIONS_ADMIN)) return 'Operations Admin';
  if (roles.includes(ROLES.FINANCE_ADMIN)) return 'Finance Admin';
  if (roles.includes(ROLES.SUPPORT_ADMIN)) return 'Support Admin';
  if (roles.includes(ROLES.SERVICE_ADMIN)) return 'Service Admin';
  if (roles.includes(ROLES.BROKER)) return 'Broker';
  if (roles.includes(ROLES.OWNER)) {
    return user?.preferences?.owner?.providerMode === 'rent'
      ? 'Rental Provider'
      : 'Property Owner';
  }
  const intent = user?.preferences?.user?.intent;
  if (intent === 'rent') return 'Tenant';
  if (intent === 'buy') return 'Buyer';
  return 'Buyer / Tenant';
}
