import {
  LEAD_KINDS,
  UNLOCK_TARGET_TYPES,
  detectContactDetails,
  validateLeadInput,
} from '@uniihub/shared';
import { ApiError } from '../../utils/ApiError.js';
import { notificationService } from '../notifications/notification.service.js';
import { paymentsService } from '../payments/payment.service.js';
import { Lead } from './lead.model.js';

const BUYER_LEAD_PROP_FIELDS =
  'title city locality exactAddress coordinates price listingType type status sellerConsent isHiddenByConsent';

function sanitizePropertySummary(prop, unlocked = false) {
  if (!prop) return null;
  const id = String(prop._id ?? prop.id);
  const base = {
    id,
    title: prop.title,
    city: prop.city,
    locality: prop.locality,
    price: prop.price,
    listingType: prop.listingType,
    type: prop.type,
    status: prop.status,
  };
  if (unlocked) {
    base.exactAddress = prop.exactAddress;
    if (prop.coordinates?.lat != null && prop.coordinates?.lng != null) {
      base.coordinates = { lat: prop.coordinates.lat, lng: prop.coordinates.lng };
    }
  }
  return base;
}

function isConsentActiveOnPopulatedProp(prop) {
  if (!prop) return false;
  return Boolean(prop.sellerConsent?.accepted && !prop.isHiddenByConsent);
}

function serializeLeadForBuyer(lead, unlocked = false) {
  const sellerDoc = lead.seller && lead.seller._id ? lead.seller : null;
  const canReveal = unlocked && isConsentActiveOnPopulatedProp(lead.property);

  return {
    id: lead.id,
    kind: lead.kind,
    message: lead.message,
    preferredVisitDate: lead.preferredVisitDate,
    preferredVisitSlot: lead.preferredVisitSlot,
    visitStatus: lead.visitStatus,
    sellerReply: lead.sellerReply,
    repliedAt: lead.repliedAt,
    createdAt: lead.createdAt,
    contactUnlocked: canReveal,
    ...(canReveal &&
      sellerDoc && {
        sellerContact: {
          name: sellerDoc.name,
          phone: sellerDoc.phone,
          email: sellerDoc.email,
        },
      }),
    property: sanitizePropertySummary(lead.property, canReveal),
  };
}

function serializeLeadForSeller(lead, unlocked = false) {
  const buyerDoc = lead.buyer && lead.buyer._id ? lead.buyer : null;
  const buyerId = String(buyerDoc?._id ?? lead.buyer ?? '');
  const canReveal = unlocked && isConsentActiveOnPopulatedProp(lead.property);

  return {
    id: lead.id,
    kind: lead.kind,
    message: lead.message,
    preferredVisitDate: lead.preferredVisitDate,
    preferredVisitSlot: lead.preferredVisitSlot,
    visitStatus: lead.visitStatus,
    sellerReply: lead.sellerReply,
    repliedAt: lead.repliedAt,
    stage: lead.stage,
    createdAt: lead.createdAt,
    buyerAlias: `Enquirer #${buyerId.slice(-6).toUpperCase()}`,
    contactUnlocked: canReveal,
    ...(canReveal &&
      buyerDoc && {
        buyerContact: {
          name: buyerDoc.name,
          phone: buyerDoc.phone,
          email: buyerDoc.email,
        },
      }),
    property: sanitizePropertySummary(lead.property, false),
  };
}

export const leadsService = {
  async createForProperty({ buyer, property, input }) {
    const errors = validateLeadInput(input);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const sellerId = String(property.owner?._id ?? property.owner);
    if (sellerId === buyer.id) {
      throw ApiError.badRequest('You cannot send an enquiry on your own listing');
    }

    const kind = input.kind || LEAD_KINDS.ENQUIRY;
    const lead = await Lead.create({
      property: property.id || property._id,
      buyer: buyer.id,
      seller: sellerId,
      kind,
      message: String(input.message).trim(),
      preferredVisitDate:
        kind === LEAD_KINDS.SITE_VISIT && input.preferredVisitDate
          ? new Date(input.preferredVisitDate)
          : null,
      preferredVisitSlot:
        kind === LEAD_KINDS.SITE_VISIT ? input.preferredVisitSlot || '' : '',
      visitStatus: kind === LEAD_KINDS.SITE_VISIT ? 'requested' : 'none',
    });

    await notificationService.create({
      userId: sellerId,
      type: 'enquiry_received',
      title:
        kind === LEAD_KINDS.SITE_VISIT
          ? `New site visit request for ${property.title}`
          : `New enquiry for ${property.title}`,
      body: String(input.message).trim().slice(0, 140),
      link: '/dashboard',
      metadata: { leadId: lead.id, propertyId: String(property.id || property._id) },
    });

    const unlocked = await paymentsService.hasActiveUnlock({
      userId: buyer.id,
      targetType: UNLOCK_TARGET_TYPES.PROPERTY,
      targetId: String(property.id || property._id),
    });
    const populated = await Lead.findById(lead._id)
      .populate('property', BUYER_LEAD_PROP_FIELDS)
      .populate('seller', 'name email phone');
    return serializeLeadForBuyer(populated, unlocked);
  },

  /**
   * Ensures a shared lead record exists when a buyer completes a paid unlock
   * so both buyer and seller immediately see each other's contact details.
   */
  async recordPaidUnlock({ propertyId, propertyTitle = 'your property', buyerId, sellerId }) {
    const existing = await Lead.findOne({ property: propertyId, buyer: buyerId });
    if (!existing) {
      await Lead.create({
        property: propertyId,
        buyer: buyerId,
        seller: sellerId,
        kind: LEAD_KINDS.ENQUIRY,
        message: 'Unlocked direct contact details and exact location.',
        stage: 'contacted',
      });
    } else if (existing.stage === 'new') {
      existing.stage = 'contacted';
      await existing.save();
    }

    await notificationService.create({
      userId: sellerId,
      type: 'enquiry_received',
      title: `Verified contact unlock on ${propertyTitle}`,
      body: 'A buyer completed a paid unlock. Both parties can now view direct contact details.',
      link: '/dashboard',
      metadata: { propertyId },
    });
  },

  async listSentByBuyer(buyer) {
    const docs = await Lead.find({ buyer: buyer.id })
      .sort({ createdAt: -1 })
      .populate('property', BUYER_LEAD_PROP_FIELDS)
      .populate('seller', 'name email phone');

    const propIds = docs.map((d) => String(d.property?._id ?? d.property)).filter(Boolean);
    const unlockedMap = await paymentsService.getActiveUnlockedBuyerSet({
      targetType: UNLOCK_TARGET_TYPES.PROPERTY,
      targetIds: propIds,
    });

    return docs.map((d) => {
      const pid = String(d.property?._id ?? d.property);
      const isUnlocked = Boolean(unlockedMap.get(pid)?.has(buyer.id));
      return serializeLeadForBuyer(d, isUnlocked);
    });
  },

  async listReceivedBySeller(seller, { propertyId } = {}) {
    const filter = { seller: seller.id };
    if (propertyId) filter.property = propertyId;
    const docs = await Lead.find(filter)
      .sort({ createdAt: -1 })
      .populate('property', BUYER_LEAD_PROP_FIELDS)
      .populate('buyer', 'name email phone');

    const propIds = docs.map((d) => String(d.property?._id ?? d.property)).filter(Boolean);
    const unlockedMap = await paymentsService.getActiveUnlockedBuyerSet({
      targetType: UNLOCK_TARGET_TYPES.PROPERTY,
      targetIds: propIds,
    });

    return docs.map((d) => {
      const pid = String(d.property?._id ?? d.property);
      const bid = String(d.buyer?._id ?? d.buyer);
      const isUnlocked = Boolean(unlockedMap.get(pid)?.has(bid));
      return serializeLeadForSeller(d, isUnlocked);
    });
  },

  async respondAsSeller(seller, leadId, { sellerReply, visitStatus }) {
    const lead = await Lead.findById(leadId)
      .populate('property', BUYER_LEAD_PROP_FIELDS)
      .populate('buyer', 'name email phone');
    if (!lead) throw ApiError.notFound('Enquiry not found');
    if (String(lead.seller) !== seller.id) {
      throw ApiError.forbidden('You can only respond to enquiries on your own listings');
    }

    const propId = String(lead.property?._id ?? lead.property);
    const buyerId = String(lead.buyer?._id ?? lead.buyer);
    const isUnlocked = await paymentsService.hasActiveUnlock({
      userId: buyerId,
      targetType: UNLOCK_TARGET_TYPES.PROPERTY,
      targetId: propId,
    });

    if (sellerReply !== undefined) {
      const trimmed = String(sellerReply).trim();
      if (trimmed.length > 1000) {
        throw ApiError.badRequest('Reply must be 1000 characters or fewer');
      }
      if (!isUnlocked) {
        const violation = detectContactDetails(trimmed);
        if (violation) {
          throw ApiError.badRequest('Validation failed', { sellerReply: violation });
        }
      }
      lead.sellerReply = trimmed;
      lead.repliedAt = new Date();
    }

    if (visitStatus !== undefined) {
      const allowed = ['confirmed', 'rescheduled', 'declined', 'completed'];
      if (!allowed.includes(visitStatus)) {
        throw ApiError.badRequest(`visitStatus must be one of: ${allowed.join(', ')}`);
      }
      lead.visitStatus = visitStatus;
      if (visitStatus === 'confirmed' || visitStatus === 'rescheduled') {
        lead.stage = 'site_visit_scheduled';
      } else if (visitStatus === 'completed') {
        lead.stage = 'site_visit_done';
      }
    } else if (lead.stage === 'new') {
      lead.stage = 'contacted';
    }

    await lead.save();

    await notificationService.create({
      userId: buyerId,
      type: 'enquiry_reply',
      title: `Update on your enquiry for ${lead.property?.title || 'a property'}`,
      body: lead.sellerReply
        ? lead.sellerReply.slice(0, 140)
        : `Site visit status updated to ${lead.visitStatus}.`,
      link: '/dashboard/user',
      metadata: { leadId: lead.id },
    });

    return serializeLeadForSeller(lead, isUnlocked);
  },

  async summarizeByProperties(propertyIds = []) {
    const map = new Map();
    if (!propertyIds.length) return map;

    const docs = await Lead.find({ property: { $in: propertyIds } }).select('property kind');
    for (const doc of docs) {
      const key = String(doc.property);
      const cur = map.get(key) || { enquiries: 0, siteVisits: 0 };
      if (doc.kind === LEAD_KINDS.SITE_VISIT) cur.siteVisits += 1;
      else cur.enquiries += 1;
      map.set(key, cur);
    }
    return map;
  },
};
