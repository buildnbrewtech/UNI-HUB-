import {
  ALL_ADMIN_ROLES,
  PAYMENT_ORDER_STATUS,
  PAYMENT_PURPOSES,
  PLAN_TIERS,
  PLANS,
  PROPERTY_STATUS,
  ROLES,
  VERIFICATION_STATUS,
  hasAdminScope,
} from '@uniihub/shared';
import { env } from '../../config/env.js';
import { PlotLayout } from '../../modules/property/map/layout.model.js';
import { Property } from '../../modules/property/property.model.js';
import { PropertyReport } from '../../modules/property/report.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { ActivityLog } from '../audit/audit.model.js';
import { auditService } from '../audit/audit.service.js';
import { authService } from '../auth/auth.service.js';
import { Lead } from '../leads/lead.model.js';
import { emailService, getBrevoRuntimeConfig } from '../notifications/index.js';
import { PaymentOrder } from '../payments/payment.model.js';
import { getRazorpayRuntimeConfig } from '../payments/razorpay.adapter.js';
import { PlanConfig } from '../plans/planConfig.model.js';
import { plansService } from '../plans/plan.service.js';
import { User } from '../users/user.model.js';
import { PlatformSettings } from './platformSettings.model.js';
import { PromotionCampaign } from './promotion.model.js';
import { ServiceRegistry } from './serviceRegistry.model.js';
import { SupportTicket } from './supportTicket.model.js';

const DEFAULT_SERVICES = [
  {
    key: 'property',
    name: 'Property Marketplace',
    description: 'Verified buy, rent, and plotted layout listings.',
    status: 'active',
    isVisible: true,
    providerTypes: ['owner', 'broker'],
    verificationRequired: true,
  },
  {
    key: 'events',
    name: 'Events',
    description: 'Event venues and verified service providers (future phase).',
    status: 'planned',
    isVisible: false,
    providerTypes: ['organizer', 'venue'],
    verificationRequired: true,
  },
  {
    key: 'interior',
    name: 'Interior Design',
    description: 'Verified interior design studios (future phase).',
    status: 'planned',
    isVisible: false,
    providerTypes: ['designer'],
    verificationRequired: true,
  },
  {
    key: 'architecture',
    name: 'Architecture',
    description: 'Licensed architects and structural planners (future phase).',
    status: 'planned',
    isVisible: false,
    providerTypes: ['architect'],
    verificationRequired: true,
  },
  {
    key: 'suppliers',
    name: 'Suppliers & Vendors',
    description: 'Construction material suppliers and vendors (future phase).',
    status: 'planned',
    isVisible: false,
    providerTypes: ['supplier'],
    verificationRequired: true,
  },
];

async function ensureDefaultPlanConfigs() {
  const count = await PlanConfig.countDocuments({});
  if (count > 0) return;

  await PlanConfig.insertMany([
    {
      slug: 'free',
      name: PLANS.free.name,
      description: 'Default free tier for property owners and brokers.',
      monthlyPriceInr: 0,
      annualPriceInr: 0,
      trialDays: 0,
      billingPeriod: 'free',
      durationDays: 0,
      isActive: true,
      isSystemDefault: true,
      limits: {
        maxActiveListings: PLANS.free.maxActiveListings,
        maxMonthlyLeads: PLANS.free.crm.maxMonthlyLeads,
        maxCustomers: PLANS.free.crm.maxCustomers,
        maxActiveReminders: env.crmFreeLimits.maxActiveReminders,
        maxLifetimeLayouts: 0,
        maxPlotsPerLayout: 0,
        teamMemberLimit: 1,
      },
      features: {
        crmAccess: true,
        advancedCrm: false,
        analyticsAccess: false,
        advancedAnalytics: false,
        plotLayoutAccess: false,
        sponsoredPriority: false,
        teamManagement: false,
        advancedReporting: false,
      },
    },
    {
      slug: 'premium',
      name: PLANS.premium.name,
      description: 'Sponsored placement, full CRM, analytics, and 1 plot layout request.',
      monthlyPriceInr: PLANS.premium.priceInr,
      annualPriceInr: PLANS.premium.priceInr * 10,
      trialDays: 0,
      billingPeriod: 'monthly',
      durationDays: PLANS.premium.durationDays,
      isActive: true,
      isSystemDefault: true,
      limits: {
        maxActiveListings: PLANS.premium.maxActiveListings,
        maxMonthlyLeads: 999999,
        maxCustomers: 999999,
        maxActiveReminders: 999999,
        maxLifetimeLayouts: PLANS.premium.maxLifetimeLayouts,
        maxPlotsPerLayout: PLANS.premium.maxPlotsPerLayout,
        teamMemberLimit: 5,
      },
      features: {
        crmAccess: true,
        advancedCrm: true,
        analyticsAccess: true,
        advancedAnalytics: true,
        plotLayoutAccess: true,
        sponsoredPriority: true,
        teamManagement: true,
        advancedReporting: true,
      },
    },
  ]);
}

async function ensureDefaultServices() {
  for (const svc of DEFAULT_SERVICES) {
    await ServiceRegistry.updateOne(
      { key: svc.key },
      { $setOnInsert: svc },
      { upsert: true },
    );
  }
}

async function ensurePlatformSettings() {
  return PlatformSettings.findOneAndUpdate(
    { key: 'default' },
    {
      $setOnInsert: {
        key: 'default',
        contactUnlockPriceInr: 199,
        gstRatePercent: env.gstRatePercent,
        plotHoldHours: env.plotHoldHours,
        reconfirmIntervalDays: env.reconfirmIntervalDays,
      },
    },
    { upsert: true, returnDocument: 'after' },
  );
}

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const adminService = {
  async getOverview(actor) {
    await Promise.all([ensureDefaultServices(), ensurePlatformSettings()]);
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const [
      totalUsers,
      activeUsers,
      suspendedUsers,
      newRegistrations,
      totalBrokers,
      totalOwners,
      verifiedProviders,
      pendingVerification,
      rejectedOrSuspendedProviders,
      totalProperties,
      activeListings,
      pendingApprovals,
      rejectedListings,
      buyListings,
      rentListings,
      projectsAndLayouts,
      activePremiumSubscriptions,
      activeFreeSubscriptions,
      capturedAgg,
      refundedAgg,
      contactUnlockTransactions,
      subscriptionTransactions,
      featuredPromotionsCount,
      recentRegistrations,
      recentProviderVerifications,
      recentPropertySubmissions,
      recentPayments,
      recentAdminActivities,
      servicesList,
      settingsDoc,
    ] = await Promise.all([
      User.countDocuments({}),
      User.countDocuments({ isActive: true, isBlocked: false }),
      User.countDocuments({ $or: [{ isBlocked: true }, { isActive: false }] }),
      User.countDocuments({ createdAt: { $gte: sevenDaysAgo } }),
      User.countDocuments({ roles: ROLES.BROKER }),
      User.countDocuments({ roles: ROLES.OWNER }),
      User.countDocuments({
        roles: { $in: [ROLES.BROKER, ROLES.OWNER] },
        'identityVerification.status': VERIFICATION_STATUS.VERIFIED,
      }),
      User.countDocuments({
        roles: { $in: [ROLES.BROKER, ROLES.OWNER] },
        'identityVerification.status': VERIFICATION_STATUS.PENDING,
      }),
      User.countDocuments({
        roles: { $in: [ROLES.BROKER, ROLES.OWNER] },
        $or: [
          { 'identityVerification.status': VERIFICATION_STATUS.REJECTED },
          { isBlocked: true },
        ],
      }),
      Property.countDocuments({}),
      Property.countDocuments({ status: PROPERTY_STATUS.LIVE }),
      Property.countDocuments({ status: PROPERTY_STATUS.PENDING }),
      Property.countDocuments({ status: PROPERTY_STATUS.REJECTED }),
      Property.countDocuments({ listingType: 'sale' }),
      Property.countDocuments({ listingType: 'rent' }),
      PlotLayout.countDocuments({}),
      User.countDocuments({
        roles: { $in: [ROLES.BROKER, ROLES.OWNER] },
        'plan.tier': PLAN_TIERS.PREMIUM,
        'plan.expiresAt': { $gt: now },
      }),
      User.countDocuments({
        roles: { $in: [ROLES.BROKER, ROLES.OWNER] },
        $or: [
          { 'plan.tier': PLAN_TIERS.FREE },
          { 'plan.expiresAt': null },
          { 'plan.expiresAt': { $lte: now } },
        ],
      }),
      PaymentOrder.aggregate([
        {
          $match: {
            status: {
              $in: [
                PAYMENT_ORDER_STATUS.CAPTURED,
                PAYMENT_ORDER_STATUS.PARTIALLY_REFUNDED,
                PAYMENT_ORDER_STATUS.REFUNDED,
              ],
            },
          },
        },
        { $group: { _id: null, totalPaise: { $sum: '$totalPaise' }, count: { $sum: 1 } } },
      ]),
      PaymentOrder.aggregate([
        { $match: { refundedPaise: { $gt: 0 } } },
        { $group: { _id: null, refundedPaise: { $sum: '$refundedPaise' }, count: { $sum: 1 } } },
      ]),
      PaymentOrder.countDocuments({
        purpose: PAYMENT_PURPOSES.CONTACT_UNLOCK,
        status: PAYMENT_ORDER_STATUS.CAPTURED,
      }),
      PaymentOrder.countDocuments({
        purpose: PAYMENT_PURPOSES.PREMIUM_PLAN,
        status: PAYMENT_ORDER_STATUS.CAPTURED,
      }),
      PromotionCampaign.countDocuments({ isActive: true }),
      User.find({})
        .sort({ createdAt: -1 })
        .limit(5)
        .select('name email roles city createdAt isBlocked'),
      User.find({ 'identityVerification.submittedAt': { $ne: null } })
        .sort({ 'identityVerification.submittedAt': -1 })
        .limit(5)
        .select('name email roles identityVerification.status identityVerification.submittedAt'),
      Property.find({})
        .sort({ createdAt: -1 })
        .limit(5)
        .select('title city locality type listingType status price createdAt'),
      hasAdminScope(actor, 'finance')
        ? PaymentOrder.find({})
            .sort({ createdAt: -1 })
            .limit(5)
            .populate('user', 'name email')
            .select('purpose totalPaise status receiptNumber createdAt')
        : Promise.resolve([]),
      ActivityLog.find({})
        .sort({ createdAt: -1 })
        .limit(8)
        .populate('actor', 'name email roles')
        .select('action summary targetType createdAt'),
      ServiceRegistry.find({}).sort({ status: 1, name: 1 }),
      ensurePlatformSettings(),
    ]);

    const totalCapturedPaise = capturedAgg[0]?.totalPaise || 0;
    const totalRefundedPaise = refundedAgg[0]?.refundedPaise || 0;
    const refundsCount = refundedAgg[0]?.count || 0;

    return {
      userStatistics: {
        totalUsers,
        activeUsers,
        suspendedUsers,
        newRegistrations,
      },
      providerStatistics: {
        totalBrokers,
        totalOwners,
        verifiedProviders,
        pendingVerification,
        rejectedOrSuspendedProviders,
      },
      propertyStatistics: {
        totalProperties,
        activeListings,
        pendingApprovals,
        rejectedListings,
        buyListings,
        rentListings,
        projectsAndLayouts,
      },
      businessStatistics: {
        activeFreeSubscriptions,
        activePremiumSubscriptions,
        contactUnlockTransactions,
        subscriptionTransactions,
        featuredListingTransactions: featuredPromotionsCount,
        totalSuccessfulCollectionsInr: Math.round(totalCapturedPaise) / 100,
        refundsCount,
        totalRefundedInr: Math.round(totalRefundedPaise) / 100,
      },
      recentActivity: {
        recentRegistrations,
        recentProviderVerifications,
        recentPropertySubmissions,
        recentPayments,
        recentAdminActivities,
      },
      services: servicesList,
      platformStatus: {
        plans: PLANS,
        settings: settingsDoc,
        plotHoldHours: settingsDoc.plotHoldHours,
        crmFreeLimits: env.crmFreeLimits,
        integrations: {
          mongodbAtlas: true,
          brevoEmail: getBrevoRuntimeConfig().enabled,
          cloudinary: env.cloudinary.enabled,
          privateS3: env.privateS3.enabled,
          razorpay: getRazorpayRuntimeConfig().enabled,
          smsGateway: Boolean(env.smsWebhookUrl),
        },
      },
    };
  },

  // ---------- User Management ----------
  async listUsers({ q = '', role = '', status = '' } = {}) {
    const filter = {};
    if (role && role !== 'all') filter.roles = role;
    if (status === 'active') {
      filter.isActive = true;
      filter.isBlocked = false;
    } else if (status === 'suspended') {
      filter.$or = [{ isBlocked: true }, { isActive: false }];
    }
    if (q.trim()) {
      const rx = new RegExp(escapeRegex(q.trim()), 'i');
      filter.$and = [...(filter.$and || []), { $or: [{ name: rx }, { email: rx }, { phone: rx }, { city: rx }] }];
    }
    return User.find(filter).sort({ createdAt: -1 }).limit(150);
  },

  async getUserDetails(userId) {
    const user = await User.findById(userId);
    if (!user) throw ApiError.notFound('User not found');
    const [properties, enquiries, reports] = await Promise.all([
      Property.find({ owner: userId }).sort({ createdAt: -1 }).limit(20).select('title city locality type listingType status price createdAt'),
      Lead.find({ $or: [{ buyer: userId }, { seller: userId }] })
        .sort({ createdAt: -1 })
        .limit(20)
        .select('kind visitStatus createdAt'),
      PropertyReport.find({ reporter: userId }).sort({ createdAt: -1 }).limit(10),
    ]);
    return { user, properties, enquiriesCount: enquiries.length, enquiries, reports };
  },

  async updateUserByAdmin(actor, userId, { name, city, bio, isActive, isBlocked, blockedReason }) {
    if (actor.id === String(userId) && (isBlocked === true || isActive === false)) {
      throw ApiError.badRequest('You cannot suspend or deactivate your own admin account');
    }
    const user = await User.findById(userId);
    if (!user) throw ApiError.notFound('User not found');

    const before = { name: user.name, city: user.city, isActive: user.isActive, isBlocked: user.isBlocked };
    if (name !== undefined) user.name = String(name).trim().slice(0, 100);
    if (city !== undefined) user.city = String(city).trim().slice(0, 80);
    if (bio !== undefined) user.bio = String(bio).trim().slice(0, 500);
    if (typeof isActive === 'boolean') user.isActive = isActive;
    if (typeof isBlocked === 'boolean') {
      user.isBlocked = isBlocked;
      user.blockedReason = isBlocked ? String(blockedReason || 'Suspended by administrator').trim() : '';
      user.blockedAt = isBlocked ? new Date() : null;
    }
    await user.save();

    await auditService.record({
      actor,
      action: 'admin.user_updated',
      targetType: 'User',
      targetId: user.id,
      summary: `Updated user ${user.email} (active=${user.isActive}, blocked=${user.isBlocked})`,
      metadata: { before, after: { name: user.name, city: user.city, isActive: user.isActive, isBlocked: user.isBlocked } },
    });

    return user;
  },

  // ---------- Provider (Broker & Owner) Management ----------
  async listProviders({ q = '', role = '', verificationStatus = '' } = {}) {
    const filter = {
      roles: role && [ROLES.BROKER, ROLES.OWNER].includes(role)
        ? role
        : { $in: [ROLES.BROKER, ROLES.OWNER] },
    };
    if (verificationStatus && verificationStatus !== 'all') {
      filter['identityVerification.status'] = verificationStatus;
    }
    if (q.trim()) {
      const rx = new RegExp(escapeRegex(q.trim()), 'i');
      filter.$or = [{ name: rx }, { email: rx }, { phone: rx }, { city: rx }];
    }
    return User.find(filter).sort({ createdAt: -1 }).limit(150);
  },

  async requestAdditionalDocs(actor, providerId, { note = '' }) {
    const cleanNote = String(note || '').trim();
    if (!cleanNote) throw ApiError.badRequest('Please specify what additional documents are needed');

    const provider = await User.findById(providerId);
    if (!provider) throw ApiError.notFound('Provider not found');

    provider.identityVerification.status = VERIFICATION_STATUS.REJECTED;
    provider.identityVerification.reviewedBy = actor.id;
    provider.identityVerification.reviewedAt = new Date();
    provider.identityVerification.note = `Additional documents requested: ${cleanNote}`;
    await provider.save();

    await emailService.sendTemplateEmailSafe({
      toEmail: provider.email,
      toName: provider.name,
      template: 'verification_status',
      variables: {
        name: provider.name,
        subject: 'Additional Documents Requested — UniiHub',
        heading: 'Additional verification documents required',
        message: `Our verification team reviewed your profile and needs additional documents: ${cleanNote}`,
        details: [{ label: 'Reviewer Note', value: cleanNote }],
        ctaLabel: 'Upload Documents',
        ctaUrl: '/dashboard/profile',
      },
      dedupeKey: `verify:more-docs:${provider.id}:${cleanNote}`,
      tags: ['verification'],
    });

    await auditService.record({
      actor,
      action: 'verification.additional_docs_requested',
      targetType: 'User',
      targetId: provider.id,
      summary: `Requested additional verification documents from ${provider.email}`,
      metadata: { note: cleanNote },
    });

    return provider;
  },

  // ---------- Dynamic Plan & Feature Management ----------
  async listPlans() {
    await ensureDefaultPlanConfigs();
    return PlanConfig.find({ isArchived: false }).sort({ monthlyPriceInr: 1, createdAt: 1 });
  },

  async createPlan(actor, input = {}) {
    await ensureDefaultPlanConfigs();
    const slug = String(input.slug || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '');
    const name = String(input.name || '').trim();
    if (!slug || !name) throw ApiError.badRequest('Plan slug and name are required');
    if (await PlanConfig.exists({ slug })) {
      throw ApiError.conflict(`A plan with slug "${slug}" already exists`);
    }

    const plan = await PlanConfig.create({
      slug,
      name,
      description: String(input.description || '').trim(),
      monthlyPriceInr: Number(input.monthlyPriceInr ?? 0),
      annualPriceInr: Number(input.annualPriceInr ?? 0),
      trialDays: Number(input.trialDays ?? 0),
      billingPeriod: input.billingPeriod || 'monthly',
      durationDays: Number(input.durationDays ?? 30),
      isActive: input.isActive !== false,
      limits: input.limits || {},
      features: input.features || {},
      updatedBy: actor.id,
    });

    await auditService.record({
      actor,
      action: 'plan.created',
      targetType: 'PlanConfig',
      targetId: plan.id,
      summary: `Created plan "${plan.name}" (${plan.slug})`,
    });
    plansService.invalidatePlanConfigCache();

    return plan;
  },

  async updatePlan(actor, planId, input = {}) {
    const plan = await PlanConfig.findById(planId);
    if (!plan) throw ApiError.notFound('Plan not found');

    const before = plan.toJSON();
    if (input.name !== undefined) plan.name = String(input.name).trim();
    if (input.description !== undefined) plan.description = String(input.description).trim();
    if (input.monthlyPriceInr !== undefined) plan.monthlyPriceInr = Number(input.monthlyPriceInr);
    if (input.annualPriceInr !== undefined) plan.annualPriceInr = Number(input.annualPriceInr);
    if (input.trialDays !== undefined) plan.trialDays = Number(input.trialDays);
    if (input.billingPeriod !== undefined) plan.billingPeriod = input.billingPeriod;
    if (input.durationDays !== undefined) plan.durationDays = Number(input.durationDays);
    if (typeof input.isActive === 'boolean') plan.isActive = input.isActive;
    if (input.limits && typeof input.limits === 'object') {
      plan.limits = { ...plan.limits.toObject(), ...input.limits };
    }
    if (input.features && typeof input.features === 'object') {
      plan.features = { ...plan.features.toObject(), ...input.features };
    }
    plan.updatedBy = actor.id;
    await plan.save();

    await auditService.record({
      actor,
      action: 'plan.updated',
      targetType: 'PlanConfig',
      targetId: plan.id,
      summary: `Updated plan "${plan.name}" (${plan.slug})`,
      metadata: { before, after: plan.toJSON() },
    });
    plansService.invalidatePlanConfigCache();

    return plan;
  },

  async archivePlan(actor, planId) {
    const plan = await PlanConfig.findById(planId);
    if (!plan) throw ApiError.notFound('Plan not found');
    if (plan.isSystemDefault) {
      throw ApiError.badRequest('System default plans (Free/Premium) cannot be deleted; deactivate instead');
    }
    plan.isArchived = true;
    plan.isActive = false;
    plan.updatedBy = actor.id;
    await plan.save();

    await auditService.record({
      actor,
      action: 'plan.archived',
      targetType: 'PlanConfig',
      targetId: plan.id,
      summary: `Archived plan "${plan.name}" (${plan.slug})`,
    });
    plansService.invalidatePlanConfigCache();

    return { archived: true, id: plan.id };
  },

  // ---------- Finance & Revenue Analytics ----------
  async getFinanceSummary({ from, to } = {}) {
    const dateFilter = {};
    if (from) dateFilter.$gte = new Date(from);
    if (to) dateFilter.$lte = new Date(to);
    const matchDate = Object.keys(dateFilter).length ? { createdAt: dateFilter } : {};

    const [byStatus, byPurpose] = await Promise.all([
      PaymentOrder.aggregate([
        { $match: matchDate },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            totalPaise: { $sum: '$totalPaise' },
            refundedPaise: { $sum: '$refundedPaise' },
          },
        },
      ]),
      PaymentOrder.aggregate([
        {
          $match: {
            ...matchDate,
            status: {
              $in: [
                PAYMENT_ORDER_STATUS.CAPTURED,
                PAYMENT_ORDER_STATUS.PARTIALLY_REFUNDED,
                PAYMENT_ORDER_STATUS.REFUNDED,
              ],
            },
          },
        },
        {
          $group: {
            _id: '$purpose',
            count: { $sum: 1 },
            grossPaise: { $sum: '$totalPaise' },
            refundedPaise: { $sum: '$refundedPaise' },
          },
        },
      ]),
    ]);

    const grossPaise = byPurpose.reduce((acc, r) => acc + (r.grossPaise || 0), 0);
    const refundedPaise = byPurpose.reduce((acc, r) => acc + (r.refundedPaise || 0), 0);

    return {
      grossCollectionsInr: Math.round(grossPaise) / 100,
      refundsInr: Math.round(refundedPaise) / 100,
      netCollectionsInr: Math.round(grossPaise - refundedPaise) / 100,
      byStatus,
      bySource: byPurpose.map((p) => ({
        purpose: p._id,
        count: p.count,
        grossInr: Math.round(p.grossPaise || 0) / 100,
        refundedInr: Math.round(p.refundedPaise || 0) / 100,
        netInr: Math.round((p.grossPaise || 0) - (p.refundedPaise || 0)) / 100,
      })),
    };
  },

  // ---------- Promotions Management ----------
  async listPromotions() {
    return PromotionCampaign.find({}).sort({ createdAt: -1 }).limit(100);
  },

  /**
   * Returns active, non-expired promotion target sets so Marketplace and search
   * rank Sponsored and Featured inventory accurately without showing expired or paused campaigns.
   */
  async getActivePromotionFlags(now = new Date()) {
    const empty = {
      sponsoredPropertyIds: new Set(),
      featuredPropertyIds: new Set(),
      featuredBrokerIds: new Set(),
      featuredProjectIds: new Set(),
    };
    try {
      const active = await PromotionCampaign.find({
        isActive: true,
        startsAt: { $lte: now },
        endsAt: { $gt: now },
      })
        .select('kind targetType targetId')
        .lean();

      for (const camp of active) {
        const tid = String(camp.targetId || '').trim();
        if (!tid) continue;
        if (camp.kind === 'sponsored_listing' && camp.targetType === 'property') {
          empty.sponsoredPropertyIds.add(tid);
        } else if (camp.kind === 'featured_property' && camp.targetType === 'property') {
          empty.featuredPropertyIds.add(tid);
        } else if (camp.kind === 'featured_broker' && camp.targetType === 'user') {
          empty.featuredBrokerIds.add(tid);
        } else if (camp.kind === 'featured_project' && camp.targetType === 'layout') {
          empty.featuredProjectIds.add(tid);
        }
      }
    } catch {
      // Safe fallback to empty sets if DB is disconnected in isolated unit checks
    }
    return empty;
  },

  async createPromotion(actor, input = {}) {
    const durationDays = Math.max(1, Number(input.durationDays) || 14);
    const startsAt = input.startsAt ? new Date(input.startsAt) : new Date();
    const endsAt = new Date(startsAt.getTime() + durationDays * 24 * 60 * 60 * 1000);
    if (!input.kind || !input.targetType || !input.targetId || !input.title) {
      throw ApiError.badRequest('kind, targetType, targetId, and title are required');
    }

    const promo = await PromotionCampaign.create({
      kind: input.kind,
      targetType: input.targetType,
      targetId: String(input.targetId).trim(),
      title: String(input.title).trim(),
      priceInr: Number(input.priceInr ?? 0),
      durationDays,
      startsAt,
      endsAt,
      isActive: input.isActive !== false,
      createdBy: actor.id,
    });

    await auditService.record({
      actor,
      action: 'promotion.created',
      targetType: 'PromotionCampaign',
      targetId: promo.id,
      summary: `Created promotion "${promo.title}" (${promo.kind})`,
    });

    return promo;
  },

  async updatePromotion(actor, id, input = {}) {
    const promo = await PromotionCampaign.findById(id);
    if (!promo) throw ApiError.notFound('Promotion not found');
    if (typeof input.isActive === 'boolean') promo.isActive = input.isActive;
    if (input.priceInr !== undefined) promo.priceInr = Number(input.priceInr);
    if (input.title !== undefined) promo.title = String(input.title).trim();
    await promo.save();

    await auditService.record({
      actor,
      action: 'promotion.updated',
      targetType: 'PromotionCampaign',
      targetId: promo.id,
      summary: `Updated promotion "${promo.title}" (active=${promo.isActive})`,
    });
    return promo;
  },

  async deletePromotion(actor, id) {
    const promo = await PromotionCampaign.findById(id);
    if (!promo) throw ApiError.notFound('Promotion not found');
    await promo.deleteOne();
    await auditService.record({
      actor,
      action: 'promotion.deleted',
      targetType: 'PromotionCampaign',
      targetId: id,
      summary: `Deleted promotion "${promo.title}"`,
    });
    return { deleted: true, id };
  },

  // ---------- Support & Complaints ----------
  async listTickets({ status = 'all', category = 'all' } = {}) {
    const filter = {};
    if (status && status !== 'all') filter.status = status;
    if (category && category !== 'all') filter.category = category;
    return SupportTicket.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('reporter', 'name email roles')
      .populate('assignedTo', 'name email roles');
  },

  async createTicket(actor, input = {}) {
    if (!input.subject || !input.description) {
      throw ApiError.badRequest('subject and description are required');
    }
    const ticket = await SupportTicket.create({
      reporter: input.reporterId || actor.id,
      reporterRole: input.reporterRole || actor.roles?.[0] || 'user',
      category: input.category || 'user_complaint',
      subject: String(input.subject).trim(),
      description: String(input.description).trim(),
      priority: input.priority || 'medium',
      assignedTo: input.assignedTo || null,
    });

    await auditService.record({
      actor,
      action: 'support.ticket_created',
      targetType: 'SupportTicket',
      targetId: ticket.id,
      summary: `Created support ticket "${ticket.subject}"`,
    });
    return ticket;
  },

  async updateTicket(actor, id, input = {}) {
    const ticket = await SupportTicket.findById(id);
    if (!ticket) throw ApiError.notFound('Support ticket not found');
    if (input.status) {
      ticket.status = input.status;
      if (['resolved', 'closed'].includes(input.status)) ticket.resolvedAt = new Date();
    }
    if (input.priority) ticket.priority = input.priority;
    if (input.assignedTo !== undefined) ticket.assignedTo = input.assignedTo || null;
    if (input.resolutionSummary !== undefined) {
      ticket.resolutionSummary = String(input.resolutionSummary).trim();
    }
    await ticket.save();

    await auditService.record({
      actor,
      action: 'support.ticket_updated',
      targetType: 'SupportTicket',
      targetId: ticket.id,
      summary: `Updated support ticket "${ticket.subject}" (status=${ticket.status})`,
    });
    return ticket;
  },

  async addTicketNote(actor, id, { note }) {
    const clean = String(note || '').trim();
    if (!clean) throw ApiError.badRequest('Note cannot be empty');
    const ticket = await SupportTicket.findById(id);
    if (!ticket) throw ApiError.notFound('Support ticket not found');
    ticket.internalNotes.push({
      author: actor.id,
      authorEmail: actor.email || '',
      note: clean,
    });
    await ticket.save();
    return ticket;
  },

  // ---------- Admin Staff & Permissions ----------
  async listAdminStaff() {
    return User.find({ roles: { $in: ALL_ADMIN_ROLES } })
      .sort({ createdAt: -1 })
      .select('name email phone roles isActive isBlocked createdAt');
  },

  async createAdminStaff(actor, { name, email, phone, password, adminRole }) {
    if (!ALL_ADMIN_ROLES.includes(adminRole)) {
      throw ApiError.badRequest(`Invalid adminRole: ${adminRole}`);
    }
    if (!name || !email || !password || String(password).length < 8) {
      throw ApiError.badRequest('name, valid email, and password (8+ chars) are required');
    }
    const cleanEmail = String(email).toLowerCase().trim();
    if (await User.exists({ email: cleanEmail })) {
      throw ApiError.conflict('An account with this email already exists');
    }

    const staff = await User.create({
      name: String(name).trim(),
      email: cleanEmail,
      ...(phone && { phone: String(phone).trim() }),
      mobileVerified: true,
      passwordHash: await authService.hashPassword(password),
      roles: [adminRole],
    });

    await auditService.record({
      actor,
      action: 'admin.staff_created',
      targetType: 'User',
      targetId: staff.id,
      summary: `Created admin staff ${staff.email} with role ${adminRole}`,
      metadata: { adminRole },
    });

    return staff;
  },

  async assignAdminRole(actor, userId, { adminRole }) {
    const allowedTargets = [...ALL_ADMIN_ROLES, 'none'];
    if (!allowedTargets.includes(adminRole)) {
      throw ApiError.badRequest(`adminRole must be one of: ${allowedTargets.join(', ')}`);
    }

    const target = await User.findById(userId);
    if (!target) throw ApiError.notFound('User not found');

    const isSelf = String(target._id) === actor.id;
    const isCurrentlySuper =
      target.roles.includes(ROLES.SUPER_ADMIN) || target.roles.includes(ROLES.ADMIN);
    if (isSelf && isCurrentlySuper && ![ROLES.SUPER_ADMIN, ROLES.ADMIN].includes(adminRole)) {
      throw ApiError.badRequest('You cannot remove your own Super Admin access');
    }

    const nonAdminRoles = target.roles.filter((r) => !ALL_ADMIN_ROLES.includes(r));
    if (adminRole === 'none') {
      target.roles = nonAdminRoles.length > 0 ? nonAdminRoles : [ROLES.USER];
    } else {
      target.roles = [...new Set([adminRole, ...nonAdminRoles])];
    }
    await target.save();

    await auditService.record({
      actor,
      action: 'admin.staff_role_updated',
      targetType: 'User',
      targetId: target.id,
      summary: `Updated admin role for ${target.email} to ${adminRole}`,
      metadata: { adminRole },
    });

    return target;
  },

  // ---------- Platform Settings & Service Registry ----------
  async getSettings() {
    return ensurePlatformSettings();
  },

  async updateSettings(actor, input = {}) {
    const settings = await ensurePlatformSettings();
    const before = settings.toJSON();
    const allowedFields = [
      'contactUnlockPriceInr',
      'gstRatePercent',
      'plotHoldHours',
      'reconfirmIntervalDays',
      'notificationsEnabled',
      'promotionDefaultDays',
      'promotionDefaultPriceInr',
      'subscriptionTrialEnabled',
    ];
    for (const f of allowedFields) {
      if (input[f] !== undefined) settings[f] = input[f];
    }
    settings.updatedBy = actor.id;
    await settings.save();

    await auditService.record({
      actor,
      action: 'admin.settings_updated',
      targetType: 'PlatformSettings',
      targetId: settings.id,
      summary: 'Updated platform operational settings',
      metadata: { before, after: settings.toJSON() },
    });

    return settings;
  },

  async listServices() {
    await ensureDefaultServices();
    return ServiceRegistry.find({}).sort({ status: 1, name: 1 });
  },

  async updateService(actor, key, input = {}) {
    await ensureDefaultServices();
    const svc = await ServiceRegistry.findOne({ key: String(key).toLowerCase() });
    if (!svc) throw ApiError.notFound('Service not found');
    if (input.name !== undefined) svc.name = String(input.name).trim();
    if (input.description !== undefined) svc.description = String(input.description).trim();
    if (input.status !== undefined) svc.status = input.status;
    if (typeof input.isVisible === 'boolean') svc.isVisible = input.isVisible;
    if (typeof input.verificationRequired === 'boolean') {
      svc.verificationRequired = input.verificationRequired;
    }
    svc.updatedBy = actor.id;
    await svc.save();

    await auditService.record({
      actor,
      action: 'admin.service_updated',
      targetType: 'ServiceRegistry',
      targetId: svc.id,
      summary: `Updated service "${svc.key}" (status=${svc.status}, visible=${svc.isVisible})`,
    });

    return svc;
  },
};
