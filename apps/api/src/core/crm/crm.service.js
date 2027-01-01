import {
  CRM_LEAD_STAGES,
  CRM_REMINDER_STATUSES,
  PLANS,
  PLAN_TIERS,
  ROLES,
  UNLOCK_TARGET_TYPES,
  isPremiumPlanActive,
  isValidEmail,
  normalizePhone,
  validateCrmCustomer,
  validateCrmLeadUpdate,
  validateCrmReminder,
  validateCrmVisitSchedule,
} from '@uniihub/shared';
import { env } from '../../config/env.js';
import { Property } from '../../modules/property/property.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { Lead, leadsService } from '../leads/index.js';
import { notificationService } from '../notifications/notification.service.js';
import { paymentsService } from '../payments/payment.service.js';
import { plansService } from '../plans/plan.service.js';
import { User } from '../users/user.model.js';
import { CrmSettings } from './crmSettings.model.js';
import { CrmCustomer } from './customer.model.js';
import { CrmPaymentReminder, PAYMENT_REMINDER_STATUSES } from './paymentReminder.model.js';
import { CrmReminder } from './reminder.model.js';

const PROP_FIELDS = 'title city locality price listingType type status sellerConsent isHiddenByConsent';
const LAYOUT_FIELDS = 'title city locality status sellerConsent isHiddenByConsent';

async function getSellerCrmLimits(user) {
  const effectivePlan = await plansService.resolveDynamicEffectivePlan(user);
  const tier =
    effectivePlan.id || (isPremiumPlanActive(user?.plan) ? PLAN_TIERS.PREMIUM : PLAN_TIERS.FREE);
  const fallbackCrm =
    tier === PLAN_TIERS.FREE
      ? {
          ...PLANS[PLAN_TIERS.FREE].crm,
          maxMonthlyLeads: env.crmFreeLimits.maxMonthlyLeads,
          maxCustomers: env.crmFreeLimits.maxCustomers,
          maxActiveReminders: env.crmFreeLimits.maxActiveReminders,
        }
      : PLANS[PLAN_TIERS.PREMIUM].crm;

  return {
    tier,
    ...fallbackCrm,
    ...(effectivePlan.crm || {}),
  };
}

function monthStartDate() {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function isConsentActive(doc) {
  if (!doc) return false;
  return Boolean(doc.sellerConsent?.accepted && !doc.isHiddenByConsent);
}

function buildCommLinks(phone) {
  const clean = normalizePhone(phone);
  if (!clean) return { callUrl: null, whatsappUrl: null };
  return {
    callUrl: `tel:+91${clean}`,
    whatsappUrl: `https://wa.me/91${clean}`,
  };
}

async function resolveUnlockMapsForLeads(leads = []) {
  const propIds = leads.map((l) => (l.property ? String(l.property._id ?? l.property) : null)).filter(Boolean);
  const layoutIds = leads.map((l) => (l.layout ? String(l.layout._id ?? l.layout) : null)).filter(Boolean);

  const [propMap, layoutMap] = await Promise.all([
    paymentsService.getActiveUnlockedBuyerSet({
      targetType: UNLOCK_TARGET_TYPES.PROPERTY,
      targetIds: propIds,
    }),
    paymentsService.getActiveUnlockedBuyerSet({
      targetType: UNLOCK_TARGET_TYPES.LAYOUT,
      targetIds: layoutIds,
    }),
  ]);

  return { propMap, layoutMap };
}

function isLeadUnlocked(lead, propMap, layoutMap) {
  const buyerId = String(lead.buyer?._id ?? lead.buyer ?? '');
  if (!buyerId) return false;
  if (lead.layout) {
    const lid = String(lead.layout._id ?? lead.layout);
    return Boolean(layoutMap.get(lid)?.has(buyerId) && isConsentActive(lead.layout));
  }
  if (lead.property) {
    const pid = String(lead.property._id ?? lead.property);
    return Boolean(propMap.get(pid)?.has(buyerId) && isConsentActive(lead.property));
  }
  return false;
}

function serializeCrmLead(lead, unlocked) {
  const buyerDoc = lead.buyer && lead.buyer._id ? lead.buyer : null;
  const buyerId = String(buyerDoc?._id ?? lead.buyer ?? '');
  const custDoc = lead.customer && lead.customer._id ? lead.customer : null;
  const isManualLead = !buyerId && custDoc?.source === 'manual';
  const effectiveUnlocked = Boolean(unlocked || isManualLead);
  const assignedDoc = lead.assignedTo && lead.assignedTo._id ? lead.assignedTo : null;

  const contactPhone = isManualLead
    ? custDoc?.phone
    : unlocked
      ? buyerDoc?.phone
      : '';
  const contactName = isManualLead
    ? custDoc?.name
    : unlocked
      ? buyerDoc?.name
      : '';
  const contactEmail = isManualLead
    ? custDoc?.email
    : unlocked
      ? buyerDoc?.email
      : '';
  const comm =
    effectiveUnlocked && contactPhone
      ? buildCommLinks(contactPhone)
      : { callUrl: null, whatsappUrl: null };

  return {
    id: lead.id,
    kind: lead.kind,
    leadSource: lead.leadSource || 'platform_enquiry',
    budget: lead.budget ?? custDoc?.budgetMax ?? null,
    stage: lead.stage,
    customStage: lead.customStage || '',
    message: lead.message,
    plotNumber: lead.plotNumber || '',
    preferredVisitDate: lead.preferredVisitDate,
    preferredVisitSlot: lead.preferredVisitSlot,
    visitStatus: lead.visitStatus,
    sellerReply: lead.sellerReply,
    repliedAt: lead.repliedAt,
    customerId: custDoc ? String(custDoc._id) : lead.customer ? String(lead.customer) : null,
    assignedTo: assignedDoc
      ? { id: assignedDoc.id, name: assignedDoc.name, email: assignedDoc.email }
      : null,
    buyerAlias: isManualLead
      ? custDoc.name
      : `Enquirer #${buyerId.slice(-6).toUpperCase()}`,
    contactUnlocked: effectiveUnlocked,
    ...(effectiveUnlocked && contactName
      ? {
          buyerContact: {
            name: contactName,
            phone: contactPhone,
            email: contactEmail,
            ...comm,
          },
        }
      : {}),
    property: lead.property
      ? {
          id: String(lead.property._id ?? lead.property.id),
          title: lead.property.title,
          city: lead.property.city,
          locality: lead.property.locality,
          price: lead.property.price,
          listingType: lead.property.listingType,
        }
      : null,
    layout: lead.layout
      ? {
          id: String(lead.layout._id ?? lead.layout.id),
          title: lead.layout.title,
          city: lead.layout.city,
          locality: lead.layout.locality,
        }
      : null,
    notes: lead.notes || [],
    activities: (lead.activities || []).slice().reverse(),
    createdAt: lead.createdAt,
    updatedAt: lead.updatedAt,
  };
}

function serializeReminder(rem) {
  const nowMs = Date.now();
  const dueMs = new Date(rem.dueAt).getTime();
  const effectiveStatus =
    rem.status === CRM_REMINDER_STATUSES.PENDING && dueMs < nowMs
      ? CRM_REMINDER_STATUSES.OVERDUE
      : rem.status;

  return {
    id: rem.id,
    title: rem.title,
    note: rem.note,
    dueAt: rem.dueAt,
    status: rem.status,
    effectiveStatus,
    completedAt: rem.completedAt,
    leadId: rem.lead ? String(rem.lead._id ?? rem.lead) : null,
    leadTitle: rem.lead?.property?.title || rem.lead?.layout?.title || '',
    customerId: rem.customer ? String(rem.customer._id ?? rem.customer) : null,
    createdAt: rem.createdAt,
  };
}

async function syncCustomerForLead(leadDoc) {
  if (!leadDoc?.seller || !leadDoc?.buyer) return null;
  const sellerId = leadDoc.seller;
  const buyerId = leadDoc.buyer;

  const update = {
    $setOnInsert: {
      seller: sellerId,
      buyer: buyerId,
      source: 'platform_enquiry',
      name: `Enquirer #${String(buyerId).slice(-6).toUpperCase()}`,
    },
    $push: {
      interactions: {
        type: leadDoc.kind || 'enquiry',
        summary: String(leadDoc.message || 'New enquiry').slice(0, 200),
        createdAt: new Date(),
      },
    },
  };

  if (leadDoc.property) {
    update.$addToSet = { ...(update.$addToSet || {}), linkedProperties: leadDoc.property };
  }
  if (leadDoc.layout) {
    update.$addToSet = { ...(update.$addToSet || {}), linkedLayouts: leadDoc.layout };
  }

  let customer;
  try {
    customer = await CrmCustomer.findOneAndUpdate(
      { seller: sellerId, buyer: buyerId },
      update,
      { upsert: true, returnDocument: 'after' },
    );
  } catch (err) {
    // Handle simultaneous first-time enquiry race cleanly
    if (err.code !== 11000) throw err;
    const retryUpdate = { $push: update.$push };
    if (update.$addToSet) retryUpdate.$addToSet = update.$addToSet;
    customer = await CrmCustomer.findOneAndUpdate(
      { seller: sellerId, buyer: buyerId },
      retryUpdate,
      { returnDocument: 'after' },
    );
  }

  if (!leadDoc.customer && customer) {
    await Lead.updateOne({ _id: leadDoc._id }, { $set: { customer: customer._id } });
  }
  return customer;
}

export const crmService = {
  async getOverview(seller) {
    const limits = await getSellerCrmLimits(seller);
    const startOfMonth = monthStartDate();

    const [monthlyLeadsCount, totalLeadsCount, customersCount, pendingReminders, settings, stageAgg] =
      await Promise.all([
        Lead.countDocuments({ seller: seller.id, createdAt: { $gte: startOfMonth } }),
        Lead.countDocuments({ seller: seller.id }),
        CrmCustomer.countDocuments({ seller: seller.id }),
        CrmReminder.find({ seller: seller.id, status: CRM_REMINDER_STATUSES.PENDING }),
        CrmSettings.findOne({ seller: seller.id }),
        Lead.aggregate([
          { $match: { $or: [{ seller: seller._id }, { assignedTo: seller._id }] } },
          { $group: { _id: '$stage', count: { $sum: 1 } } },
        ]),
      ]);

    const stageCounts = {};
    for (const row of stageAgg) {
      if (row._id) stageCounts[row._id] = row.count;
    }

    const nowMs = Date.now();
    const overdueCount = pendingReminders.filter((r) => new Date(r.dueAt).getTime() < nowMs).length;

    return {
      tier: limits.tier,
      limits,
      stageCounts,
      usage: {
        monthlyLeadsCount,
        totalLeadsCount,
        customersCount,
        activeRemindersCount: pendingReminders.length,
        overdueRemindersCount: overdueCount,
      },
      customStages: limits.customStages ? settings?.customStages || [] : [],
    };
  },

  async listLeads(seller, query = {}) {
    const limits = await getSellerCrmLimits(seller);
    const filter = {
      $or: [{ seller: seller.id }, { assignedTo: seller.id }],
    };

    if (query.stage) filter.stage = query.stage;
    if (query.customStage && limits.customStages) filter.customStage = query.customStage;
    if (query.kind) filter.kind = query.kind;

    let docs = await Lead.find(filter)
      .sort({ createdAt: -1 })
      .populate('property', PROP_FIELDS)
      .populate('layout', LAYOUT_FIELDS)
      .populate('buyer', 'name email phone')
      .populate('customer', 'name email phone source budgetMax')
      .populate('assignedTo', 'name email');

    const { propMap, layoutMap } = await resolveUnlockMapsForLeads(docs);
    let serialized = docs.map((d) => serializeCrmLead(d, isLeadUnlocked(d, propMap, layoutMap)));

    if (query.unlockedOnly === 'true') {
      serialized = serialized.filter((l) => l.contactUnlocked);
    }

    if (query.q) {
      const q = String(query.q).trim().toLowerCase();
      serialized = serialized.filter((l) => {
        const hay = [
          l.buyerAlias,
          l.buyerContact?.name,
          l.property?.title,
          l.property?.locality,
          l.layout?.title,
          l.message,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      });
    }

    const monthlyLimit = limits.maxMonthlyLeads;
    const truncated = Boolean(monthlyLimit != null && serialized.length > monthlyLimit);
    const items = monthlyLimit != null ? serialized.slice(0, monthlyLimit) : serialized;

    return {
      items,
      totalMatched: serialized.length,
      truncatedByFreeLimit: truncated,
      maxMonthlyLeads: monthlyLimit,
    };
  },

  async createManualLead(seller, input = {}) {
    const name = String(input.name || '').trim();
    const cleanPhone = input.phone ? normalizePhone(input.phone) : '';
    const email = String(input.email || '').trim().toLowerCase();
    const requirement = String(input.requirement || input.message || '').trim();
    const stage = input.stage || 'new';
    const leadSource = String(input.leadSource || 'manual').trim().slice(0, 40);
    const budget =
      input.budget !== undefined && input.budget !== null && input.budget !== ''
        ? Number(input.budget)
        : null;

    const errors = {};
    if (name.length < 2 || name.length > 120) errors.name = 'Customer name is required (2–120 chars)';
    if (!cleanPhone) errors.phone = 'Enter a valid 10-digit Indian mobile number';
    if (email && !isValidEmail(email)) errors.email = 'Enter a valid email address';
    if (requirement.length < 3 || requirement.length > 1000) {
      errors.requirement = 'Enter customer requirement (3–1000 characters)';
    }
    if (!CRM_LEAD_STAGES.includes(stage)) errors.stage = 'Select a valid lead stage';
    if (budget !== null && (!Number.isFinite(budget) || budget < 0)) {
      errors.budget = 'Budget must be a non-negative number';
    }
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    let linkedProp = null;
    if (input.propertyId) {
      linkedProp = await Property.findOne({ _id: input.propertyId, owner: seller.id });
      if (!linkedProp) throw ApiError.badRequest('Selected property does not belong to you');
    }

    return plansService.withSellerLock(seller.id, async (freshSeller) => {
      const limits = await getSellerCrmLimits(freshSeller);
      const startOfMonth = monthStartDate();
      if (limits.maxMonthlyLeads != null && limits.maxMonthlyLeads < 900000) {
        const mCount = await Lead.countDocuments({
          seller: seller.id,
          createdAt: { $gte: startOfMonth },
        });
        if (mCount >= limits.maxMonthlyLeads) {
          throw ApiError.forbidden(
            `CRM monthly lead limit reached (${mCount}/${limits.maxMonthlyLeads}).`,
          );
        }
      }

      let customer = await CrmCustomer.findOne({ seller: seller.id, phone: cleanPhone });
      if (!customer) {
        if (limits.maxCustomers != null && limits.maxCustomers < 900000) {
          const cCount = await CrmCustomer.countDocuments({ seller: seller.id });
          if (cCount >= limits.maxCustomers) {
            throw ApiError.forbidden(
              `CRM customer limit reached (${cCount}/${limits.maxCustomers}).`,
            );
          }
        }
        customer = await CrmCustomer.create({
          seller: seller.id,
          source: 'manual',
          name,
          phone: cleanPhone,
          email,
          budgetMax: budget,
          ...(linkedProp && { linkedProperties: [linkedProp._id] }),
          notes: input.note ? [{ text: String(input.note).trim() }] : [],
          interactions: [{ type: 'lead_created', summary: `Added lead (${leadSource}): ${requirement.slice(0, 120)}` }],
        });
      }

      const lead = await Lead.create({
        seller: seller.id,
        buyer: null,
        customer: customer._id,
        property: linkedProp ? linkedProp._id : null,
        leadSource,
        budget,
        stage,
        message: requirement,
        notes: input.note ? [{ text: String(input.note).trim(), author: seller.id }] : [],
        activities: [
          {
            type: 'lead.created_manual',
            summary: `Lead added manually (${leadSource})`,
            actor: seller.id,
          },
        ],
      });

      const populated = await Lead.findById(lead._id)
        .populate('property', PROP_FIELDS)
        .populate('customer', 'name email phone source budgetMax');
      return serializeCrmLead(populated, true);
    });
  },

  async updateLead(seller, leadId, input = {}) {
    const errors = validateCrmLeadUpdate(input);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const lead = await Lead.findById(leadId)
      .populate('property', PROP_FIELDS)
      .populate('layout', LAYOUT_FIELDS)
      .populate('buyer', 'name email phone')
      .populate('customer', 'name email phone source budgetMax')
      .populate('assignedTo', 'name email');

    if (!lead) throw ApiError.notFound('Lead not found');
    const isOwnerOrAssignee =
      String(lead.seller) === seller.id || String(lead.assignedTo?._id || '') === seller.id;
    if (!isOwnerOrAssignee) {
      throw ApiError.forbidden('You do not have access to this lead');
    }

    const limits = await getSellerCrmLimits(seller);

    if (input.customStage !== undefined && input.customStage !== '') {
      if (!limits.customStages) {
        throw ApiError.forbidden('Custom lead stages require an active Premium plan');
      }
      lead.customStage = String(input.customStage).trim();
      lead.activities.push({
        type: 'lead.custom_stage',
        summary: `Custom stage set to "${lead.customStage}"`,
        actor: seller.id,
      });
    }

    if (input.stage !== undefined && input.stage !== lead.stage) {
      lead.stage = input.stage;
      lead.activities.push({
        type: 'lead.stage_changed',
        summary: `Stage changed to ${input.stage.replace(/_/g, ' ')}`,
        actor: seller.id,
      });
    }

    if (input.assignedTo !== undefined) {
      if (!limits.teamAssignment) {
        throw ApiError.forbidden('Assigning leads to brokers/team members requires Premium');
      }
      if (!input.assignedTo) {
        lead.assignedTo = null;
      } else {
        const assignee = await User.findById(input.assignedTo);
        if (!assignee || assignee.isBlocked) {
          throw ApiError.badRequest('Assignee user not found or blocked');
        }
        lead.assignedTo = assignee._id;
        lead.activities.push({
          type: 'lead.assigned',
          summary: `Assigned lead to ${assignee.name}`,
          actor: seller.id,
        });
      }
    }

    if (input.note) {
      const cleanNote = String(input.note).trim();
      lead.notes.push({ text: cleanNote, author: seller.id });
      lead.activities.push({
        type: 'lead.note',
        summary: `Added CRM note: ${cleanNote.slice(0, 80)}`,
        actor: seller.id,
      });
    }

    await lead.save();
    await lead.populate('assignedTo', 'name email');

    const { propMap, layoutMap } = await resolveUnlockMapsForLeads([lead]);
    return serializeCrmLead(lead, isLeadUnlocked(lead, propMap, layoutMap));
  },

  async setCustomStages(seller, stages = []) {
    const limits = await getSellerCrmLimits(seller);
    if (!limits.customStages) {
      throw ApiError.forbidden('Custom lead stages require an active Premium plan');
    }
    if (!Array.isArray(stages) || stages.length > 12) {
      throw ApiError.badRequest('Provide an array of up to 12 custom stage names');
    }
    const clean = [
      ...new Set(stages.map((s) => String(s || '').trim()).filter((s) => s.length >= 2 && s.length <= 60)),
    ];
    const doc = await CrmSettings.findOneAndUpdate(
      { seller: seller.id },
      { $set: { customStages: clean } },
      { upsert: true, returnDocument: 'after' },
    );
    return doc.customStages;
  },

  async listCustomers(seller, query = {}) {
    // Ensure any existing leads for this seller have synced customer profiles
    const existingLeads = await Lead.find({ seller: seller.id, customer: null }).limit(100);
    for (const l of existingLeads) {
      await syncCustomerForLead(l);
    }

    const docs = await CrmCustomer.find({ seller: seller.id })
      .sort({ updatedAt: -1 })
      .populate('buyer', 'name email phone')
      .populate('linkedProperties', 'title city locality sellerConsent isHiddenByConsent')
      .populate('linkedLayouts', 'title city locality sellerConsent isHiddenByConsent');

    // Determine which platform buyers have unlocked at least one linked property/layout
    const buyerUnlockIds = new Set();
    const allPropIds = [];
    const allLayoutIds = [];
    for (const c of docs) {
      for (const p of c.linkedProperties || []) allPropIds.push(String(p._id ?? p));
      for (const l of c.linkedLayouts || []) allLayoutIds.push(String(l._id ?? l));
    }

    const [propMap, layoutMap] = await Promise.all([
      paymentsService.getActiveUnlockedBuyerSet({
        targetType: UNLOCK_TARGET_TYPES.PROPERTY,
        targetIds: allPropIds,
      }),
      paymentsService.getActiveUnlockedBuyerSet({
        targetType: UNLOCK_TARGET_TYPES.LAYOUT,
        targetIds: allLayoutIds,
      }),
    ]);

    for (const c of docs) {
      if (!c.buyer) continue;
      const bid = String(c.buyer._id ?? c.buyer);
      const hasPropUnlock = (c.linkedProperties || []).some(
        (p) => propMap.get(String(p._id ?? p))?.has(bid) && isConsentActive(p),
      );
      const hasLayoutUnlock = (c.linkedLayouts || []).some(
        (l) => layoutMap.get(String(l._id ?? l))?.has(bid) && isConsentActive(l),
      );
      if (hasPropUnlock || hasLayoutUnlock) {
        buyerUnlockIds.add(bid);
      }
    }

    let items = docs.map((c) => {
      const isManual = c.source === 'manual';
      const bid = c.buyer ? String(c.buyer._id ?? c.buyer) : '';
      const contactUnlocked = isManual || (bid && buyerUnlockIds.has(bid));
      const phone = isManual ? c.phone : contactUnlocked ? c.buyer?.phone : '';
      const email = isManual ? c.email : contactUnlocked ? c.buyer?.email : '';
      const displayName = isManual
        ? c.name
        : contactUnlocked && c.buyer?.name
          ? c.buyer.name
          : c.name;
      const comm = contactUnlocked && phone ? buildCommLinks(phone) : { callUrl: null, whatsappUrl: null };

      return {
        id: c.id,
        source: c.source,
        name: displayName,
        preferredCity: c.preferredCity,
        budgetMax: c.budgetMax,
        contactUnlocked: Boolean(contactUnlocked),
        ...(contactUnlocked && { phone, email, ...comm }),
        linkedProperties: (c.linkedProperties || []).map((p) => ({
          id: String(p._id ?? p.id),
          title: p.title,
          locality: p.locality,
          city: p.city,
        })),
        linkedLayouts: (c.linkedLayouts || []).map((l) => ({
          id: String(l._id ?? l.id),
          title: l.title,
          locality: l.locality,
          city: l.city,
        })),
        notes: c.notes || [],
        interactions: (c.interactions || []).slice().reverse(),
        updatedAt: c.updatedAt,
      };
    });

    if (query.q) {
      const q = String(query.q).trim().toLowerCase();
      items = items.filter((c) =>
        `${c.name} ${c.preferredCity} ${c.phone || ''}`.toLowerCase().includes(q),
      );
    }

    return items;
  },

  async createCustomer(seller, input = {}) {
    const errors = validateCrmCustomer(input);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const cleanPhone = input.phone ? normalizePhone(input.phone) : '';

    return plansService.withSellerLock(seller.id, async (freshSeller) => {
      if (cleanPhone) {
        const dup = await CrmCustomer.findOne({ seller: seller.id, phone: cleanPhone });
        if (dup) {
          throw ApiError.conflict(`A customer with mobile +91 ${cleanPhone} already exists`);
        }
      }

      const limits = await getSellerCrmLimits(freshSeller);
      if (limits.maxCustomers != null) {
        const count = await CrmCustomer.countDocuments({ seller: seller.id });
        if (count >= limits.maxCustomers) {
          const upgradeHint =
            limits.tier === PLAN_TIERS.FREE
              ? ' Upgrade to Premium for unlimited customers.'
              : '';
          throw ApiError.forbidden(
            `CRM customer limit reached (${count}/${limits.maxCustomers}).${upgradeHint}`,
          );
        }
      }

      return CrmCustomer.create({
        seller: seller.id,
        source: 'manual',
        name: String(input.name).trim(),
        phone: cleanPhone,
        email: String(input.email || '').trim().toLowerCase(),
        preferredCity: String(input.preferredCity || '').trim(),
        budgetMax: input.budgetMax ? Number(input.budgetMax) : null,
        notes: input.note ? [{ text: String(input.note).trim() }] : [],
        interactions: [{ type: 'created', summary: 'Added customer manually to CRM' }],
      });
    });
  },

  async addCustomerNote(seller, customerId, note) {
    const clean = String(note || '').trim();
    if (!clean || clean.length > 1000) {
      throw ApiError.badRequest('Validation failed', { note: 'Note must be 1 to 1000 characters' });
    }
    const customer = await CrmCustomer.findOne({ _id: customerId, seller: seller.id });
    if (!customer) throw ApiError.notFound('Customer not found');

    customer.notes.push({ text: clean });
    customer.interactions.push({ type: 'note', summary: clean.slice(0, 140) });
    await customer.save();
    return customer;
  },

  async listReminders(seller) {
    const docs = await CrmReminder.find({ seller: seller.id })
      .sort({ status: 1, dueAt: 1 })
      .populate({
        path: 'lead',
        populate: [
          { path: 'property', select: 'title' },
          { path: 'layout', select: 'title' },
        ],
      });
    return docs.map(serializeReminder);
  },

  async createReminder(seller, input = {}) {
    const errors = validateCrmReminder(input);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    if (input.leadId) {
      const ownedLead = await Lead.exists({ _id: input.leadId, seller: seller.id });
      if (!ownedLead) throw ApiError.notFound('Lead not found');
    }
    if (input.customerId) {
      const ownedCustomer = await CrmCustomer.exists({ _id: input.customerId, seller: seller.id });
      if (!ownedCustomer) throw ApiError.notFound('Customer not found');
    }

    return plansService.withSellerLock(seller.id, async (freshSeller) => {
      const limits = await getSellerCrmLimits(freshSeller);
      if (limits.maxActiveReminders != null) {
        const pendingCount = await CrmReminder.countDocuments({
          seller: seller.id,
          status: CRM_REMINDER_STATUSES.PENDING,
        });
        if (pendingCount >= limits.maxActiveReminders) {
          const upgradeHint =
            limits.tier === PLAN_TIERS.FREE
              ? ' Complete existing reminders or upgrade to Premium.'
              : ' Complete existing reminders to add more.';
          throw ApiError.forbidden(
            `CRM active reminder limit reached (${pendingCount}/${limits.maxActiveReminders}).${upgradeHint}`,
          );
        }
      }

      const rem = await CrmReminder.create({
        seller: seller.id,
        lead: input.leadId || null,
        customer: input.customerId || null,
        title: String(input.title).trim(),
        note: String(input.note || '').trim(),
        dueAt: new Date(input.dueAt),
      });

      if (input.leadId) {
        await Lead.updateOne(
          { _id: input.leadId, seller: seller.id },
          {
            $push: {
              activities: {
                type: 'reminder.created',
                summary: `Follow-up scheduled: ${rem.title}`,
                actor: seller.id,
              },
            },
          },
        );
      }

      return serializeReminder(rem);
    });
  },

  async updateReminderStatus(seller, reminderId, statusOrInput) {
    const payload =
      typeof statusOrInput === 'string' ? { status: statusOrInput } : statusOrInput || {};
    const rem = await CrmReminder.findOne({ _id: reminderId, seller: seller.id });
    if (!rem) throw ApiError.notFound('Reminder not found');

    if (payload.status !== undefined) {
      if (![CRM_REMINDER_STATUSES.PENDING, CRM_REMINDER_STATUSES.COMPLETED].includes(payload.status)) {
        throw ApiError.badRequest('Invalid reminder status');
      }
      rem.status = payload.status;
      rem.completedAt = payload.status === CRM_REMINDER_STATUSES.COMPLETED ? new Date() : null;
    }
    if (payload.dueAt !== undefined) {
      const dt = new Date(payload.dueAt);
      if (Number.isNaN(dt.getTime())) throw ApiError.badRequest('Provide a valid due date and time');
      rem.dueAt = dt;
    }
    if (payload.note !== undefined) {
      rem.note = String(payload.note || '').trim().slice(0, 500);
    }
    await rem.save();
    return serializeReminder(rem);
  },

  async listPaymentReminders(seller) {
    const docs = await CrmPaymentReminder.find({ seller: seller.id }).sort({ dueDate: 1 });
    const nowMs = Date.now();
    return docs.map((d) => {
      const obj = d.toJSON();
      if (
        obj.status !== 'paid' &&
        new Date(obj.dueDate).getTime() < nowMs &&
        obj.status === 'pending'
      ) {
        obj.effectiveStatus = 'overdue';
      } else {
        obj.effectiveStatus = obj.status;
      }
      return obj;
    });
  },

  async createPaymentReminder(seller, input = {}) {
    const customerName = String(input.customerName || '').trim();
    const purpose = String(input.purpose || '').trim();
    const expectedAmount = Number(input.expectedAmount);
    const dueDate = new Date(input.dueDate);
    const status = input.status || 'pending';

    const errors = {};
    if (customerName.length < 2) errors.customerName = 'Customer name is required';
    if (purpose.length < 2) errors.purpose = 'Payment purpose is required';
    if (!Number.isFinite(expectedAmount) || expectedAmount <= 0) {
      errors.expectedAmount = 'Expected amount must be greater than 0';
    }
    if (!input.dueDate || Number.isNaN(dueDate.getTime())) {
      errors.dueDate = 'Valid due date is required';
    }
    if (!PAYMENT_REMINDER_STATUSES.includes(status)) {
      errors.status = 'Invalid payment tracking status';
    }
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    if (input.customerId) {
      const owned = await CrmCustomer.exists({ _id: input.customerId, seller: seller.id });
      if (!owned) throw ApiError.badRequest('Customer not found');
    }

    const doc = await CrmPaymentReminder.create({
      seller: seller.id,
      customer: input.customerId || null,
      customerName,
      purpose,
      expectedAmount,
      dueDate,
      status,
      note: String(input.note || '').trim().slice(0, 500),
    });
    return doc.toJSON();
  },

  async updatePaymentReminder(seller, id, input = {}) {
    const doc = await CrmPaymentReminder.findOne({ _id: id, seller: seller.id });
    if (!doc) throw ApiError.notFound('Payment reminder not found');
    if (input.status !== undefined) {
      if (!PAYMENT_REMINDER_STATUSES.includes(input.status)) {
        throw ApiError.badRequest('Invalid payment tracking status');
      }
      doc.status = input.status;
    }
    if (input.dueDate !== undefined) {
      const dt = new Date(input.dueDate);
      if (Number.isNaN(dt.getTime())) throw ApiError.badRequest('Invalid due date');
      doc.dueDate = dt;
    }
    if (input.note !== undefined) doc.note = String(input.note || '').trim().slice(0, 500);
    if (input.expectedAmount !== undefined) {
      const amt = Number(input.expectedAmount);
      if (!Number.isFinite(amt) || amt <= 0) throw ApiError.badRequest('Invalid amount');
      doc.expectedAmount = amt;
    }
    await doc.save();
    return doc.toJSON();
  },

  async deletePaymentReminder(seller, id) {
    const deleted = await CrmPaymentReminder.findOneAndDelete({ _id: id, seller: seller.id });
    if (!deleted) throw ApiError.notFound('Payment reminder not found');
    return { deleted: true };
  },

  async listSiteVisits(seller) {
    const docs = await Lead.find({
      seller: seller.id,
      $or: [{ kind: 'site_visit' }, { visitStatus: { $ne: 'none' } }, { preferredVisitDate: { $ne: null } }],
    })
      .sort({ preferredVisitDate: 1, createdAt: -1 })
      .populate('property', PROP_FIELDS)
      .populate('layout', LAYOUT_FIELDS)
      .populate('buyer', 'name email phone');

    const { propMap, layoutMap } = await resolveUnlockMapsForLeads(docs);
    return docs.map((d) => serializeCrmLead(d, isLeadUnlocked(d, propMap, layoutMap)));
  },

  async updateSiteVisit(seller, leadId, input = {}) {
    const lead = await Lead.findById(leadId)
      .populate('property', PROP_FIELDS)
      .populate('layout', LAYOUT_FIELDS)
      .populate('buyer', 'name email phone');

    if (!lead) throw ApiError.notFound('Lead not found');
    if (String(lead.seller) !== seller.id) {
      throw ApiError.forbidden('You can only manage visits on your own listings');
    }

    const { propMap, layoutMap } = await resolveUnlockMapsForLeads([lead]);
    const unlocked = isLeadUnlocked(lead, propMap, layoutMap);

    const errors = validateCrmVisitSchedule(input, { contactUnlocked: unlocked });
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    if (input.preferredVisitDate !== undefined) {
      lead.preferredVisitDate = input.preferredVisitDate ? new Date(input.preferredVisitDate) : null;
    }
    if (input.preferredVisitSlot !== undefined) {
      lead.preferredVisitSlot = input.preferredVisitSlot;
    }
    if (input.visitStatus !== undefined) {
      lead.visitStatus = input.visitStatus;
      if (['confirmed', 'rescheduled'].includes(input.visitStatus)) {
        lead.stage = 'site_visit_scheduled';
      } else if (input.visitStatus === 'completed') {
        lead.stage = 'site_visit_done';
      }
    }
    if (input.note) {
      lead.sellerReply = String(input.note).trim();
      lead.repliedAt = new Date();
    }

    lead.activities.push({
      type: 'visit.updated',
      summary: `Site visit ${lead.visitStatus}${lead.preferredVisitDate ? ` (${new Date(lead.preferredVisitDate).toLocaleDateString()})` : ''}`,
      actor: seller.id,
    });

    await lead.save();

    await notificationService.create({
      userId: String(lead.buyer?._id ?? lead.buyer),
      type: 'enquiry_reply',
      title: `Site visit update: ${lead.property?.title || lead.layout?.title || 'Listing'}`,
      body: `Status: ${lead.visitStatus}${lead.preferredVisitDate ? ` on ${new Date(lead.preferredVisitDate).toLocaleDateString()}` : ''}`,
      link: '/dashboard/user',
      metadata: { leadId: lead.id },
    });

    return serializeCrmLead(lead, unlocked);
  },

  async getAdvancedAnalytics(seller) {
    const limits = await getSellerCrmLimits(seller);
    if (!limits.advancedAnalytics) {
      throw ApiError.forbidden('Advanced CRM analytics & reports require an active Premium plan');
    }

    const leads = await Lead.find({ seller: seller.id });
    const stageBreakdown = {};
    for (const l of leads) {
      stageBreakdown[l.stage] = (stageBreakdown[l.stage] || 0) + 1;
    }

    const converted = stageBreakdown.converted || 0;
    const total = leads.length;
    const conversionRate = total > 0 ? Math.round((converted / total) * 1000) / 10 : 0;

    return {
      totalLeads: total,
      convertedLeads: converted,
      conversionRatePercent: conversionRate,
      stageBreakdown,
    };
  },
};

// Automatically capture every property/layout/plot enquiry & paid unlock into CrmCustomer
leadsService.registerCustomerSync(syncCustomerForLead);
