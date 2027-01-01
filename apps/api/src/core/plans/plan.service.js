import crypto from 'node:crypto';
import {
  PLANS,
  PLAN_ACTIVE_PROPERTY_STATUSES,
  PLAN_ELIGIBLE_ROLES,
  PLAN_TIERS,
  isPremiumPlanActive,
  isSellerAccount,
  resolveEffectivePlan,
  validateAdminPlanAssignment,
} from '@uniihub/shared';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { auditService } from '../audit/audit.service.js';
import { notificationService } from '../notifications/notification.service.js';
import { PlanConfig } from './planConfig.model.js';
import { User } from '../users/user.model.js';

const LOCK_TTL_MS = 10_000;
const LOCK_WAIT_TIMEOUT_MS = 15_000;
const LOCK_RETRY_DELAY_MS = 15;
const PLAN_CACHE_TTL_MS = 60_000;

let planCache = { map: null, loadedAt: 0 };

function toNullableLimit(val, fallbackVal) {
  if (val === null) return null;
  if (val === undefined) return fallbackVal ?? null;
  const n = Number(val);
  return Number.isFinite(n) ? n : (fallbackVal ?? null);
}

function mapConfigDocToPlan(doc, fallback = PLANS[PLAN_TIERS.FREE]) {
  return {
    id: doc.slug,
    name: doc.name || fallback.name,
    priceInr: Number(doc.monthlyPriceInr ?? fallback.priceInr ?? 0),
    annualPriceInr: Number(doc.annualPriceInr ?? fallback.annualPriceInr ?? 0),
    trialDays: Number(doc.trialDays ?? 0),
    billingPeriod: doc.billingPeriod || 'monthly',
    durationDays: Number(doc.durationDays ?? fallback.durationDays ?? 30),
    maxActiveListings: Number(doc.limits?.maxActiveListings ?? fallback.maxActiveListings ?? 5),
    maxLifetimeLayouts: Number(doc.limits?.maxLifetimeLayouts ?? fallback.maxLifetimeLayouts ?? 0),
    maxPlotsPerLayout: Number(doc.limits?.maxPlotsPerLayout ?? fallback.maxPlotsPerLayout ?? 100),
    sponsoredPriority: Boolean(doc.features?.sponsoredPriority ?? fallback.sponsoredPriority),
    analyticsAccess: Boolean(doc.features?.analyticsAccess ?? fallback.analyticsAccess),
    crmAccess: Boolean(doc.features?.crmAccess ?? fallback.crmAccess),
    advancedCrm: Boolean(doc.features?.advancedCrm ?? false),
    advancedAnalytics: Boolean(doc.features?.advancedAnalytics ?? false),
    plotLayoutAccess: Boolean(doc.features?.plotLayoutAccess ?? false),
    teamManagement: Boolean(doc.features?.teamManagement ?? false),
    advancedReporting: Boolean(doc.features?.advancedReporting ?? false),
    crm: {
      basicCrm: Boolean(doc.features?.crmAccess ?? fallback.crm?.basicCrm ?? true),
      maxMonthlyLeads: toNullableLimit(doc.limits?.maxMonthlyLeads, fallback.crm?.maxMonthlyLeads ?? 25),
      maxCustomers: toNullableLimit(doc.limits?.maxCustomers, fallback.crm?.maxCustomers ?? 20),
      maxActiveReminders: toNullableLimit(doc.limits?.maxActiveReminders, fallback.crm?.maxActiveReminders ?? 15),
      customStages: Boolean(doc.features?.advancedCrm ?? fallback.crm?.customStages ?? false),
      advancedAnalytics: Boolean(doc.features?.advancedAnalytics ?? fallback.crm?.advancedAnalytics ?? false),
      teamAssignment: Boolean(doc.features?.teamManagement ?? fallback.crm?.teamAssignment ?? false),
      teamMemberLimit: toNullableLimit(doc.limits?.teamMemberLimit, fallback.crm?.teamMemberLimit ?? 1),
    },
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function acquireSellerQuotaLock(sellerId) {
  const token = crypto.randomUUID();
  const deadline = Date.now() + LOCK_WAIT_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const now = new Date();
    const locked = await User.findOneAndUpdate(
      {
        _id: sellerId,
        $or: [{ quotaLockUntil: null }, { quotaLockUntil: { $lte: now } }],
      },
      {
        $set: {
          quotaLockUntil: new Date(now.getTime() + LOCK_TTL_MS),
          quotaLockToken: token,
        },
      },
      { returnDocument: 'after' },
    );

    if (locked) return { seller: locked, token };
    await sleep(LOCK_RETRY_DELAY_MS);
  }

  throw ApiError.tooManyRequests('Concurrent listing update in progress, please retry');
}

async function releaseSellerQuotaLock(sellerId, token) {
  await User.updateOne(
    { _id: sellerId, quotaLockToken: token },
    { $set: { quotaLockUntil: null, quotaLockToken: null } },
  );
}

export const plansService = {
  invalidatePlanConfigCache() {
    planCache = { map: null, loadedAt: 0 };
  },

  async getRuntimePlansMap() {
    const now = Date.now();
    if (planCache.map && now - planCache.loadedAt < PLAN_CACHE_TTL_MS) {
      return planCache.map;
    }

    const baseMap = {
      [PLAN_TIERS.FREE]: {
        ...PLANS[PLAN_TIERS.FREE],
        crm: {
          ...PLANS[PLAN_TIERS.FREE].crm,
          maxMonthlyLeads: env.crmFreeLimits.maxMonthlyLeads,
          maxCustomers: env.crmFreeLimits.maxCustomers,
          maxActiveReminders: env.crmFreeLimits.maxActiveReminders,
        },
      },
      [PLAN_TIERS.PREMIUM]: {
        ...PLANS[PLAN_TIERS.PREMIUM],
        crm: {
          ...PLANS[PLAN_TIERS.PREMIUM].crm,
        },
      },
    };

    try {
      const docs = await PlanConfig.find({ isArchived: false, isActive: true }).lean();
      for (const doc of docs) {
        const fallback = baseMap[doc.slug] || PLANS[PLAN_TIERS.FREE];
        baseMap[doc.slug] = mapConfigDocToPlan(doc, fallback);
      }
      planCache = { map: baseMap, loadedAt: now };
    } catch {
      // Safe fallback to shared PLANS if DB is momentarily unavailable
    }
    return baseMap;
  },

  async resolveDynamicEffectivePlan(user, nowMs = Date.now()) {
    const plansMap = await this.getRuntimePlansMap();
    const baseEffective = resolveEffectivePlan(user, nowMs);
    const tierKey = baseEffective.id;
    return plansMap[tierKey] || baseEffective;
  },

  async getSharedConfig() {
    const plansMap = await this.getRuntimePlansMap();
    return {
      plans: plansMap,
      eligibleRoles: PLAN_ELIGIBLE_ROLES,
      activeStatuses: PLAN_ACTIVE_PROPERTY_STATUSES,
    };
  },

  async buildPlanSnapshot(user, activeListingsCount = 0) {
    if (!isSellerAccount(user)) {
      throw ApiError.forbidden('Plans are available only for owner and broker accounts');
    }

    const nowMs = Date.now();
    const plansMap = await this.getRuntimePlansMap();
    const effective = await this.resolveDynamicEffectivePlan(user, nowMs);
    const premiumPlan = plansMap[PLAN_TIERS.PREMIUM] || PLANS[PLAN_TIERS.PREMIUM];
    const wasPremium = user.plan?.tier === PLAN_TIERS.PREMIUM;
    const isExpired = Boolean(wasPremium && !isPremiumPlanActive(user.plan, nowMs));
    const overLimit = activeListingsCount > effective.maxActiveListings;
    const layoutAlreadyUsed = Boolean(user.layoutUsedAt);

    return {
      effectiveTier: effective.id,
      plan: effective,
      subscription: {
        storedTier: user.plan?.tier || PLAN_TIERS.FREE,
        startedAt: user.plan?.startedAt || null,
        expiresAt: user.plan?.expiresAt || null,
        assignedBy: user.plan?.assignedBy || 'system',
        note: user.plan?.note || '',
        isExpired,
      },
      usage: {
        activeStatuses: PLAN_ACTIVE_PROPERTY_STATUSES,
        activeListingsCount,
        maxActiveListings: effective.maxActiveListings,
        remainingSlots: Math.max(0, effective.maxActiveListings - activeListingsCount),
        overLimit,
      },
      features: {
        sponsoredPriority: effective.sponsoredPriority,
        analyticsAccess: effective.analyticsAccess,
        crmAccess: effective.crmAccess,
        layoutEligibleNow: effective.maxLifetimeLayouts > 0 && !layoutAlreadyUsed,
        layoutUsedAt: user.layoutUsedAt || null,
        maxPlotsPerLayout: premiumPlan.maxPlotsPerLayout,
      },
    };
  },

  async assertSellerFeature(user, featureKey, featureLabel) {
    if (!isSellerAccount(user)) {
      throw ApiError.forbidden('Seller account (owner or broker) required');
    }
    const plansMap = await this.getRuntimePlansMap();
    const effective = await this.resolveDynamicEffectivePlan(user);
    const premiumPlan = plansMap[PLAN_TIERS.PREMIUM] || PLANS[PLAN_TIERS.PREMIUM];
    if (!effective[featureKey]) {
      throw ApiError.forbidden(
        `${featureLabel} requires an active Premium plan (₹${premiumPlan.priceInr} / ${premiumPlan.durationDays} days)`,
      );
    }
    return effective;
  },

  /**
   * Serializes per-seller quota-checked mutations using the atomic MongoDB document lock.
   */
  async withSellerLock(sellerId, actionFn) {
    const { seller, token } = await acquireSellerQuotaLock(sellerId);
    try {
      return await actionFn(seller);
    } finally {
      await releaseSellerQuotaLock(sellerId, token);
    }
  },

  /**
   * Serializes concurrent active-listing creations/transitions per seller using an atomic
   * MongoDB document lock so simultaneous requests can never exceed maxActiveListings.
   */
  async withSellerActiveSlot(sellerId, countActiveFn, actionFn) {
    const { seller, token } = await acquireSellerQuotaLock(sellerId);
    try {
      if (!isSellerAccount(seller)) {
        throw ApiError.forbidden('Plans apply only to owner and broker accounts');
      }

      const plansMap = await this.getRuntimePlansMap();
      const effective = await this.resolveDynamicEffectivePlan(seller);
      const premiumPlan = plansMap[PLAN_TIERS.PREMIUM] || PLANS[PLAN_TIERS.PREMIUM];
      const activeCount = await countActiveFn(sellerId);

      if (activeCount >= effective.maxActiveListings) {
        throw ApiError.forbidden(
          `Active listing limit reached (${activeCount}/${effective.maxActiveListings} on ${effective.name} plan). ` +
            (effective.id === PLAN_TIERS.FREE
              ? `Upgrade to Premium for up to ${premiumPlan.maxActiveListings} active listings.`
              : 'Move an existing active listing to sold/rented before activating another.'),
        );
      }

      return await actionFn({ seller, effectivePlan: effective, activeCount });
    } finally {
      await releaseSellerQuotaLock(sellerId, token);
    }
  },

  /**
   * Reserves the once-per-account layout request entitlement (max 100 plots) atomically.
   */
  async reserveOncePerAccountLayout(sellerId, plotCount = 0) {
    const plansMap = await this.getRuntimePlansMap();
    const maxPlots = (plansMap[PLAN_TIERS.PREMIUM] || PLANS[PLAN_TIERS.PREMIUM]).maxPlotsPerLayout;
    if (plotCount > maxPlots) {
      throw ApiError.badRequest(`A layout can contain at most ${maxPlots} plots`);
    }

    const seller = await User.findById(sellerId);
    if (!seller || !isSellerAccount(seller)) {
      throw ApiError.forbidden('Owner or broker account required');
    }
    const effective = await this.resolveDynamicEffectivePlan(seller);
    if (effective.maxLifetimeLayouts < 1) {
      throw ApiError.forbidden('Active Premium plan is required to request a plot layout');
    }

    const reserved = await User.findOneAndUpdate(
      { _id: sellerId, layoutUsedAt: null },
      { $set: { layoutUsedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!reserved) {
      throw ApiError.conflict('Your one-time Premium plot layout entitlement has already been used');
    }
    return reserved;
  },

  async adminListSellers() {
    return User.find({ roles: { $in: PLAN_ELIGIBLE_ROLES } })
      .sort({ createdAt: -1 })
      .limit(100);
  },

  async adminAssignPlan(admin, targetUserId, input = {}) {
    const errors = validateAdminPlanAssignment(input);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const user = await User.findById(targetUserId);
    if (!user) throw ApiError.notFound('User not found');
    if (!isSellerAccount(user)) {
      throw ApiError.badRequest('Plans can only be assigned to owner or broker accounts');
    }

    const now = new Date();
    const note = String(input.note || '').trim();

    if (input.tier === PLAN_TIERS.PREMIUM) {
      user.plan = {
        tier: PLAN_TIERS.PREMIUM,
        startedAt: now,
        expiresAt: new Date(input.expiresAt),
        assignedBy: 'admin',
        note,
      };
    } else {
      user.plan = {
        tier: PLAN_TIERS.FREE,
        startedAt: null,
        expiresAt: null,
        assignedBy: 'admin',
        note,
      };
    }
    await user.save();

    await notificationService.create({
      userId: user.id,
      type: 'verification_update',
      title:
        input.tier === PLAN_TIERS.PREMIUM
          ? 'Premium plan activated on your account'
          : 'Your account plan was updated to Free',
      body:
        input.tier === PLAN_TIERS.PREMIUM
          ? `Premium benefits are active until ${new Date(input.expiresAt).toLocaleDateString()}.`
          : 'Your account is now on the Free plan (existing listings remain intact).',
      link: '/dashboard',
    });

    await auditService.record({
      actor: admin,
      action: `plan.admin_assigned_${input.tier}`,
      targetType: 'User',
      targetId: user.id,
      summary: `Assigned ${input.tier} plan to ${user.email}${input.tier === PLAN_TIERS.PREMIUM ? ` until ${new Date(input.expiresAt).toISOString()}` : ''}`,
      metadata: { tier: input.tier, expiresAt: user.plan.expiresAt, note },
    });

    return user;
  },

  async grantPaidPremium(userId, durationDays = PLANS[PLAN_TIERS.PREMIUM].durationDays) {
    const user = await User.findById(userId);
    if (!user) throw ApiError.notFound('User not found');
    if (!isSellerAccount(user)) {
      throw ApiError.forbidden('Premium plan applies only to owner and broker accounts');
    }

    const now = new Date();
    const currentlyActive = isPremiumPlanActive(user.plan, now.getTime());
    const baseMs = currentlyActive
      ? new Date(user.plan.expiresAt).getTime()
      : now.getTime();
    const nextExpiresAt = new Date(baseMs + durationDays * 24 * 60 * 60 * 1000);

    user.plan = {
      tier: PLAN_TIERS.PREMIUM,
      startedAt: currentlyActive && user.plan.startedAt ? user.plan.startedAt : now,
      expiresAt: nextExpiresAt,
      assignedBy: 'payment',
      note: currentlyActive ? 'Early renewal (+30 days)' : 'Paid Premium activation',
    };
    await user.save();
    return { user, expiresAt: nextExpiresAt, wasEarlyRenewal: currentlyActive };
  },

  async revokePaidPremiumDays(userId, daysToRevoke = PLANS[PLAN_TIERS.PREMIUM].durationDays) {
    const user = await User.findById(userId);
    if (!user || !user.plan?.expiresAt) return user;

    const adjustedMs =
      new Date(user.plan.expiresAt).getTime() - daysToRevoke * 24 * 60 * 60 * 1000;

    if (adjustedMs <= Date.now()) {
      user.plan = {
        tier: PLAN_TIERS.FREE,
        startedAt: null,
        expiresAt: null,
        assignedBy: 'payment',
        note: 'Reverted to Free after full refund',
      };
    } else {
      user.plan.expiresAt = new Date(adjustedMs);
      user.plan.note = 'Adjusted expiry after full refund of one renewal period';
    }
    await user.save();
    return user;
  },
};
