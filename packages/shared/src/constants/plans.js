import { CRM_FREE_DEFAULTS } from './crm.js';
import { ACTIVE_PROPERTY_STATUSES } from './property.js';
import { SELLER_ROLES } from './roles.js';

export const PLAN_TIERS = Object.freeze({
  FREE: 'free',
  PREMIUM: 'premium',
});

export const ALL_PLAN_TIERS = Object.values(PLAN_TIERS);
export const PLAN_ELIGIBLE_ROLES = SELLER_ROLES; // ['owner', 'broker']
export const PLAN_ACTIVE_PROPERTY_STATUSES = ACTIVE_PROPERTY_STATUSES; // ['pending', 'live', 'on_hold']

/**
 * Single shared plan configuration used across backend enforcement and frontend UI.
 */
export const PLANS = Object.freeze({
  [PLAN_TIERS.FREE]: Object.freeze({
    id: PLAN_TIERS.FREE,
    name: 'Free',
    priceInr: 0,
    durationDays: null,
    maxActiveListings: 5,
    sponsoredPriority: false,
    analyticsAccess: false,
    crmAccess: false,
    maxLifetimeLayouts: 0,
    maxPlotsPerLayout: 0,
    crm: Object.freeze({
      basicCrm: true,
      maxMonthlyLeads: CRM_FREE_DEFAULTS.maxMonthlyLeads,
      maxCustomers: CRM_FREE_DEFAULTS.maxCustomers,
      maxActiveReminders: CRM_FREE_DEFAULTS.maxActiveReminders,
      customStages: false,
      advancedAnalytics: false,
      teamAssignment: false,
    }),
  }),
  [PLAN_TIERS.PREMIUM]: Object.freeze({
    id: PLAN_TIERS.PREMIUM,
    name: 'Premium',
    priceInr: 999,
    durationDays: 30,
    maxActiveListings: 25,
    sponsoredPriority: true,
    analyticsAccess: true,
    crmAccess: true,
    maxLifetimeLayouts: 1,
    maxPlotsPerLayout: 100,
    crm: Object.freeze({
      basicCrm: true,
      maxMonthlyLeads: null,
      maxCustomers: null,
      maxActiveReminders: null,
      customStages: true,
      advancedAnalytics: true,
      teamAssignment: true,
    }),
  }),
});

export function isSellerAccount(user) {
  return Boolean(user?.roles?.some((r) => PLAN_ELIGIBLE_ROLES.includes(r)));
}

export function isPremiumPlanActive(plan, nowMs = Date.now()) {
  if (!plan || plan.tier !== PLAN_TIERS.PREMIUM || !plan.expiresAt) return false;
  const exp = new Date(plan.expiresAt).getTime();
  return Number.isFinite(exp) && exp > nowMs;
}

export function resolveEffectivePlan(user, nowMs = Date.now()) {
  if (isSellerAccount(user) && isPremiumPlanActive(user?.plan, nowMs)) {
    return PLANS[PLAN_TIERS.PREMIUM];
  }
  return PLANS[PLAN_TIERS.FREE];
}

export function validateAdminPlanAssignment(input = {}, nowMs = Date.now()) {
  const errors = {};
  if (!ALL_PLAN_TIERS.includes(input.tier)) {
    errors.tier = `Tier must be one of: ${ALL_PLAN_TIERS.join(', ')}`;
  }
  if (input.tier === PLAN_TIERS.PREMIUM) {
    if (!input.expiresAt) {
      errors.expiresAt = 'An expiry date is required when assigning Premium';
    } else {
      const ts = new Date(input.expiresAt).getTime();
      if (!Number.isFinite(ts) || ts <= nowMs) {
        errors.expiresAt = 'Expiry date must be in the future';
      }
    }
  }
  if (input.note !== undefined && String(input.note).trim().length > 300) {
    errors.note = 'Note must be 300 characters or fewer';
  }
  return errors;
}
