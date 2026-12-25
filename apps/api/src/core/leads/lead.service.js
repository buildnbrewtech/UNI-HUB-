import {
  LEAD_KINDS,
  detectContactDetails,
  validateLeadInput,
} from '@uniihub/shared';
import { ApiError } from '../../utils/ApiError.js';
import { notificationService } from '../notifications/notification.service.js';
import { Lead } from './lead.model.js';

function sanitizePropertySummary(prop) {
  if (!prop) return null;
  const id = String(prop._id ?? prop.id);
  return {
    id,
    title: prop.title,
    city: prop.city,
    locality: prop.locality,
    price: prop.price,
    listingType: prop.listingType,
    type: prop.type,
    status: prop.status,
  };
}

function serializeLeadForBuyer(lead) {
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
    property: sanitizePropertySummary(lead.property),
  };
}

function serializeLeadForSeller(lead) {
  const buyerId = String(lead.buyer?._id ?? lead.buyer ?? '');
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
    // Contacts remain hidden until Phase 4 paid unlock
    buyerAlias: `Enquirer #${buyerId.slice(-6).toUpperCase()}`,
    contactUnlocked: false,
    property: sanitizePropertySummary(lead.property),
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

    const populated = await Lead.findById(lead._id).populate(
      'property',
      'title city locality price listingType type status',
    );
    return serializeLeadForBuyer(populated);
  },

  async listSentByBuyer(buyer) {
    const docs = await Lead.find({ buyer: buyer.id })
      .sort({ createdAt: -1 })
      .populate('property', 'title city locality price listingType type status');
    return docs.map(serializeLeadForBuyer);
  },

  async listReceivedBySeller(seller, { propertyId } = {}) {
    const filter = { seller: seller.id };
    if (propertyId) filter.property = propertyId;
    const docs = await Lead.find(filter)
      .sort({ createdAt: -1 })
      .populate('property', 'title city locality price listingType type status');
    return docs.map(serializeLeadForSeller);
  },

  async respondAsSeller(seller, leadId, { sellerReply, visitStatus }) {
    const lead = await Lead.findById(leadId).populate(
      'property',
      'title city locality price listingType type status',
    );
    if (!lead) throw ApiError.notFound('Enquiry not found');
    if (String(lead.seller) !== seller.id) {
      throw ApiError.forbidden('You can only respond to enquiries on your own listings');
    }

    if (sellerReply !== undefined) {
      const trimmed = String(sellerReply).trim();
      if (trimmed.length > 1000) {
        throw ApiError.badRequest('Reply must be 1000 characters or fewer');
      }
      const violation = detectContactDetails(trimmed);
      if (violation) {
        throw ApiError.badRequest('Validation failed', { sellerReply: violation });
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
      userId: String(lead.buyer),
      type: 'enquiry_reply',
      title: `Update on your enquiry for ${lead.property?.title || 'a property'}`,
      body: lead.sellerReply
        ? lead.sellerReply.slice(0, 140)
        : `Site visit status updated to ${lead.visitStatus}.`,
      link: '/dashboard/user',
      metadata: { leadId: lead.id },
    });

    return serializeLeadForSeller(lead);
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
