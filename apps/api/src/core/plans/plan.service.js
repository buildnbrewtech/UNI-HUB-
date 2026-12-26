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
import { ApiError } from '../../utils/ApiError.js';
import { auditService } from '../audit/audit.service.js';
import { notificationService } from '../notifications/notification.service.js';
import { User } from '../users/user.model.js';

const LOCK_TTL_MS = 10_000;
const LOCK_WAIT_TIMEOUT_MS = 5_000;
const LOCK_RETRY_DELAY_MS = 15;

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
  getSharedConfig() {
    return {
      plans: PLANS,
      eligibleRoles: PLAN_ELIGIBLE_ROLES,
      activeStatuses: PLAN_ACTIVE_PROPERTY_STATUSES,
    };
  },

  buildPlanSnapshot(user, activeListingsCount = 0) {
    if (!isSellerAccount(user)) {
      throw ApiError.forbidden('Plans are available only for owner and broker accounts');
    }

    const nowMs = Date.now();
    const effective = resolveEffectivePlan(user, nowMs);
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
        maxPlotsPerLayout: PLANS[PLAN_TIERS.PREMIUM].maxPlotsPerLayout,
      },
    };
  },

  assertSellerFeature(user, featureKey, featureLabel) {
    if (!isSellerAccount(user)) {
      throw ApiError.forbidden('Seller account (owner or broker) required');
    }
    const effective = resolveEffectivePlan(user);
    if (!effective[featureKey]) {
      throw ApiError.forbidden(
        `${featureLabel} requires an active Premium plan (₹${PLANS[PLAN_TIERS.PREMIUM].priceInr} / ${PLANS[PLAN_TIERS.PREMIUM].durationDays} days)`,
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

      const effective = resolveEffectivePlan(seller);
      const activeCount = await countActiveFn(sellerId);

      if (activeCount >= effective.maxActiveListings) {
        throw ApiError.forbidden(
          `Active listing limit reached (${activeCount}/${effective.maxActiveListings} on ${effective.name} plan). ` +
            (effective.id === PLAN_TIERS.FREE
              ? `Upgrade to Premium for up to ${PLANS[PLAN_TIERS.PREMIUM].maxActiveListings} active listings.`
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
    const maxPlots = PLANS[PLAN_TIERS.PREMIUM].maxPlotsPerLayout;
    if (plotCount > maxPlots) {
      throw ApiError.badRequest(`A layout can contain at most ${maxPlots} plots`);
    }

    const seller = await User.findById(sellerId);
    if (!seller || !isSellerAccount(seller)) {
      throw ApiError.forbidden('Owner or broker account required');
    }
    const effective = resolveEffectivePlan(seller);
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
