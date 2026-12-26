import {
  CONSENT_TERMS_VERSION,
  FILE_CATEGORIES,
  LAYOUT_STATUS,
  MAX_PLOTS_PER_LAYOUT,
  MODERATION_STATUS,
  PLOT_HOLD_REQUEST_STATUS,
  PLOT_STATUS,
  ROLES,
  UNLOCK_TARGET_TYPES,
  validateAdminLayoutDecision,
  validateLayoutRequest,
  validatePlotHoldRequest,
  validatePlotInput,
} from '@uniihub/shared';
import { env } from '../../../config/env.js';
import { auditService } from '../../../core/audit/index.js';
import { filesService } from '../../../core/files/index.js';
import { leadsService } from '../../../core/leads/index.js';
import { notificationService } from '../../../core/notifications/index.js';
import { paymentsService } from '../../../core/payments/index.js';
import { plansService } from '../../../core/plans/index.js';
import { ApiError } from '../../../utils/ApiError.js';
import { PlotLayout } from './layout.model.js';
import { Plot } from './plot.model.js';

const SELLER_POPULATE = 'name email phone roles plan layoutUsedAt isBlocked isActive';
const FILE_POPULATE = 'category visibility originalName mimeType sizeBytes moderationStatus';

const isAdmin = (user) => Boolean(user?.roles?.includes(ROLES.ADMIN));
const sellerIdOf = (layout) => String(layout.seller?._id ?? layout.seller ?? '');
const isLayoutSeller = (user, layout) => Boolean(user) && sellerIdOf(layout) === user.id;

function computePlotSvgMap(plots = []) {
  const allPts = [];
  for (const p of plots) {
    const ring = p.boundary?.coordinates?.[0] || [];
    for (const pt of ring) {
      allPts.push([Number(pt[0]), Number(pt[1])]);
    }
  }
  if (!allPts.length) return new Map();

  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of allPts) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  const spanLng = Math.max(maxLng - minLng, 1e-6);
  const spanLat = Math.max(maxLat - minLat, 1e-6);
  const pad = 50;
  const width = 900;
  const height = 500;
  const scale = Math.min(width / spanLng, height / spanLat);
  const offsetX = pad + (width - spanLng * scale) / 2;
  const offsetY = pad + (height - spanLat * scale) / 2;

  const out = new Map();
  for (const p of plots) {
    const ring = p.boundary?.coordinates?.[0] || [];
    const svgPoints = ring.map(([lng, lat]) => [
      Math.round((offsetX + (Number(lng) - minLng) * scale) * 10) / 10,
      // Invert Y so north is up in SVG
      Math.round((offsetY + (maxLat - Number(lat)) * scale) * 10) / 10,
    ]);
    out.set(String(p._id ?? p.id), svgPoints);
  }
  return out;
}

function serializePlot(plot, svgPoints, { canSeeFullMap, viewerId, isSellerOrAdmin }) {
  const base = {
    id: plot.id,
    layoutId: String(plot.layout),
    plotNumber: plot.plotNumber,
    sizeSqFt: plot.sizeSqFt,
    facing: plot.facing,
    price: plot.price,
    status: plot.status,
    notes: plot.notes || '',
    svgPoints: svgPoints || [],
    hold: {
      status: plot.hold?.status || PLOT_HOLD_REQUEST_STATUS.NONE,
      expiresAt: plot.hold?.expiresAt || null,
      requestedByMe: Boolean(
        viewerId && plot.hold?.requestedBy && String(plot.hold.requestedBy) === viewerId,
      ),
      heldByMe: Boolean(
        viewerId && plot.hold?.heldBy && String(plot.hold.heldBy) === viewerId,
      ),
      ...(isSellerOrAdmin && {
        requestedBy: plot.hold?.requestedBy ? String(plot.hold.requestedBy) : null,
        requestNote: plot.hold?.requestNote || '',
        heldBy: plot.hold?.heldBy ? String(plot.hold.heldBy) : null,
      }),
    },
  };

  if (canSeeFullMap) {
    base.boundary = plot.boundary;
  }

  return base;
}

function serializeLayout(layout, plots = [], { viewer = null, unlocked = false } = {}) {
  const adminView = isAdmin(viewer);
  const sellerView = isLayoutSeller(viewer, layout);
  const canSeeFullMap = adminView || sellerView || unlocked;
  const consentActive = Boolean(layout.sellerConsent?.accepted && !layout.isHiddenByConsent);
  const canSeeContacts = (adminView || sellerView || unlocked) && consentActive;

  const sellerDoc = layout.seller && layout.seller._id ? layout.seller : null;
  const listedByRole = sellerDoc?.roles?.includes(ROLES.BROKER) ? ROLES.BROKER : ROLES.OWNER;

  const brochureObj =
    layout.brochure && layout.brochure._id
      ? adminView || sellerView || layout.brochure.moderationStatus === MODERATION_STATUS.APPROVED
        ? {
            id: layout.brochure.id,
            originalName: layout.brochure.originalName,
            url: `/api/v1/files/media/${String(layout.brochure._id ?? layout.brochure.id)}`,
            moderationStatus: layout.brochure.moderationStatus,
          }
        : null
      : null;

  const svgMap = computePlotSvgMap(plots);
  const serializedPlots = plots.map((p) =>
    serializePlot(p, svgMap.get(String(p._id ?? p.id)), {
      canSeeFullMap,
      viewerId: viewer?.id || null,
      isSellerOrAdmin: adminView || sellerView,
    }),
  );

  const counts = {
    total: serializedPlots.length,
    available: serializedPlots.filter((p) => p.status === PLOT_STATUS.AVAILABLE).length,
    on_hold: serializedPlots.filter((p) => p.status === PLOT_STATUS.ON_HOLD).length,
    sold: serializedPlots.filter((p) => p.status === PLOT_STATUS.SOLD).length,
    reserved: serializedPlots.filter((p) => p.status === PLOT_STATUS.RESERVED).length,
  };

  const out = {
    id: layout.id,
    title: layout.title,
    description: layout.description,
    city: layout.city,
    locality: layout.locality,
    totalAreaSqFt: layout.totalAreaSqFt,
    estimatedPlots: layout.estimatedPlots,
    status: layout.status,
    shareSlug: layout.shareSlug,
    holdHours: layout.holdHours || env.plotHoldHours,
    listedByRole,
    brochure: brochureObj,
    counts,
    plots: serializedPlots,
    createdAt: layout.createdAt,
    updatedAt: layout.updatedAt,
    contactProtected: !canSeeFullMap,
    contactUnlocked: unlocked,
    isOwnerView: sellerView || adminView,
    mapMode: canSeeFullMap ? 'satellite' : 'plain_svg',
    unlockEligible:
      !adminView &&
      !sellerView &&
      !unlocked &&
      layout.status === LAYOUT_STATUS.LIVE &&
      !layout.isHiddenByConsent &&
      Boolean(layout.sellerConsent?.accepted),
  };

  if (canSeeFullMap) {
    out.exactAddress = layout.exactAddress;
    out.coordinates = layout.coordinates;
  }

  if (canSeeContacts && sellerDoc) {
    out.sellerContact = {
      name: sellerDoc.name,
      phone: sellerDoc.phone,
      email: sellerDoc.email,
      listedByRole,
    };
  }

  if (adminView || sellerView) {
    out.rejectionReason = layout.rejectionReason || '';
    out.isHiddenByConsent = Boolean(layout.isHiddenByConsent);
    out.sellerConsent = layout.sellerConsent;
    out.ownershipDocs = (layout.ownershipDocs || []).map((d) => ({
      id: d.id,
      originalName: d.originalName,
    }));
  }

  if (adminView && sellerDoc) {
    out.sellerAccount = {
      id: sellerDoc.id,
      name: sellerDoc.name,
      email: sellerDoc.email,
      phone: sellerDoc.phone,
      roles: sellerDoc.roles,
    };
  }

  return out;
}

export const plotMapService = {
  async expireStalePlotHolds(layoutId = null) {
    const filter = {
      status: PLOT_STATUS.ON_HOLD,
      'hold.expiresAt': { $ne: null, $lte: new Date() },
    };
    if (layoutId) filter.layout = layoutId;
    const res = await Plot.updateMany(filter, {
      $set: {
        status: PLOT_STATUS.AVAILABLE,
        'hold.status': PLOT_HOLD_REQUEST_STATUS.EXPIRED,
        'hold.releasedAt': new Date(),
      },
    });
    return { expiredHoldsCount: res.modifiedCount || 0 };
  },

  async requestLayout(seller, input = {}) {
    const errors = validateLayoutRequest(input);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    let brochureId = null;
    if (input.brochureId) {
      const bAsset = await filesService.findOwnedAssets(
        seller.id,
        [input.brochureId],
        FILE_CATEGORIES.BROCHURE,
      );
      brochureId = bAsset[0]._id;
    }

    let ownershipDocIds = [];
    if (input.ownershipDocIds?.length) {
      const docs = await filesService.findOwnedAssets(
        seller.id,
        input.ownershipDocIds,
        FILE_CATEGORIES.OWNERSHIP_DOC,
      );
      ownershipDocIds = docs.map((d) => d._id);
    }

    // Enforce Premium + once-per-account layout entitlement atomically
    await plansService.reserveOncePerAccountLayout(seller.id, Number(input.estimatedPlots));

    const holdHoursRaw = Number(input.holdHours);
    const holdHours =
      Number.isFinite(holdHoursRaw) && holdHoursRaw >= 1 && holdHoursRaw <= 168
        ? holdHoursRaw
        : env.plotHoldHours;

    const layout = await PlotLayout.create({
      seller: seller.id,
      title: String(input.title).trim(),
      description: String(input.description).trim(),
      city: String(input.city).trim(),
      locality: String(input.locality).trim(),
      exactAddress: String(input.exactAddress).trim(),
      coordinates: {
        lat: Number(input.coordinates.lat),
        lng: Number(input.coordinates.lng),
      },
      totalAreaSqFt:
        input.totalAreaSqFt != null && input.totalAreaSqFt !== ''
          ? Number(input.totalAreaSqFt)
          : null,
      estimatedPlots: Number(input.estimatedPlots),
      brochure: brochureId,
      ownershipDocs: ownershipDocIds,
      holdHours,
      status: LAYOUT_STATUS.PENDING,
      sellerConsent: {
        accepted: true,
        acceptedAt: new Date(),
        termsVersion: CONSENT_TERMS_VERSION,
        withdrawnAt: null,
      },
      isHiddenByConsent: false,
    });

    await auditService.record({
      actor: seller,
      action: 'layout.requested',
      targetType: 'PlotLayout',
      targetId: layout.id,
      summary: `Submitted layout request "${layout.title}" (${layout.estimatedPlots} estimated plots)`,
    });

    return this.getLayoutById(layout.id, seller);
  },

  async listPublic(query = {}) {
    await this.expireStalePlotHolds();
    const filter = { status: LAYOUT_STATUS.LIVE, isHiddenByConsent: false };
    if (query.city) filter.city = new RegExp(String(query.city).trim(), 'i');
    if (query.locality) filter.locality = new RegExp(String(query.locality).trim(), 'i');

    const docs = await PlotLayout.find(filter)
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('seller', SELLER_POPULATE)
      .populate('brochure', FILE_POPULATE);

    const visibleDocs = docs.filter((d) => !d.seller?.isBlocked);
    const layoutIds = visibleDocs.map((d) => d._id);
    const allPlots = await Plot.find({ layout: { $in: layoutIds } }).sort({ plotNumber: 1 });
    const plotsByLayout = new Map();
    for (const p of allPlots) {
      const k = String(p.layout);
      if (!plotsByLayout.has(k)) plotsByLayout.set(k, []);
      plotsByLayout.get(k).push(p);
    }

    return visibleDocs.map((d) =>
      serializeLayout(d, plotsByLayout.get(d.id) || [], { viewer: null, unlocked: false }),
    );
  },

  async listMine(seller) {
    await this.expireStalePlotHolds();
    const docs = await PlotLayout.find({ seller: seller.id })
      .sort({ createdAt: -1 })
      .populate('seller', SELLER_POPULATE)
      .populate('brochure', FILE_POPULATE)
      .populate('ownershipDocs', FILE_POPULATE);

    const layoutIds = docs.map((d) => d._id);
    const allPlots = await Plot.find({ layout: { $in: layoutIds } }).sort({ plotNumber: 1 });
    const plotsByLayout = new Map();
    for (const p of allPlots) {
      const k = String(p.layout);
      if (!plotsByLayout.has(k)) plotsByLayout.set(k, []);
      plotsByLayout.get(k).push(p);
    }

    return docs.map((d) =>
      serializeLayout(d, plotsByLayout.get(d.id) || [], { viewer: seller, unlocked: false }),
    );
  },

  async adminListQueue(status = LAYOUT_STATUS.PENDING) {
    await this.expireStalePlotHolds();
    const filter = status && status !== 'all' ? { status } : {};
    const docs = await PlotLayout.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('seller', SELLER_POPULATE)
      .populate('brochure', FILE_POPULATE)
      .populate('ownershipDocs', FILE_POPULATE);

    const layoutIds = docs.map((d) => d._id);
    const allPlots = await Plot.find({ layout: { $in: layoutIds } }).sort({ plotNumber: 1 });
    const plotsByLayout = new Map();
    for (const p of allPlots) {
      const k = String(p.layout);
      if (!plotsByLayout.has(k)) plotsByLayout.set(k, []);
      plotsByLayout.get(k).push(p);
    }

    return docs.map((d) =>
      serializeLayout(d, plotsByLayout.get(d.id) || [], {
        viewer: { roles: [ROLES.ADMIN] },
        unlocked: false,
      }),
    );
  },

  async getLayoutById(layoutId, viewer = null, plotFilters = {}) {
    await this.expireStalePlotHolds(layoutId);
    const layout = await PlotLayout.findById(layoutId)
      .populate('seller', SELLER_POPULATE)
      .populate('brochure', FILE_POPULATE)
      .populate('ownershipDocs', FILE_POPULATE);

    if (!layout) throw ApiError.notFound('Plot layout not found');

    const adminView = isAdmin(viewer);
    const sellerView = isLayoutSeller(viewer, layout);
    if (!adminView && !sellerView) {
      if (layout.status !== LAYOUT_STATUS.LIVE || layout.isHiddenByConsent || layout.seller?.isBlocked) {
        throw ApiError.notFound('Plot layout is not publicly available');
      }
    }

    const plotQuery = { layout: layout._id };
    if (plotFilters.status) plotQuery.status = plotFilters.status;
    if (plotFilters.facing) plotQuery.facing = plotFilters.facing;
    if (plotFilters.minPrice != null && plotFilters.minPrice !== '') {
      plotQuery.price = { ...(plotQuery.price || {}), $gte: Number(plotFilters.minPrice) };
    }
    if (plotFilters.maxPrice != null && plotFilters.maxPrice !== '') {
      plotQuery.price = { ...(plotQuery.price || {}), $lte: Number(plotFilters.maxPrice) };
    }
    if (plotFilters.minSize != null && plotFilters.minSize !== '') {
      plotQuery.sizeSqFt = { ...(plotQuery.sizeSqFt || {}), $gte: Number(plotFilters.minSize) };
    }

    const plots = await Plot.find(plotQuery).sort({ plotNumber: 1 });

    let unlocked = false;
    if (viewer && !adminView && !sellerView) {
      unlocked = await paymentsService.hasActiveUnlock({
        userId: viewer.id,
        targetType: UNLOCK_TARGET_TYPES.LAYOUT,
        targetId: layout.id,
      });
    }

    return serializeLayout(layout, plots, { viewer, unlocked });
  },

  async getByShareSlug(slug, viewer = null, plotFilters = {}) {
    const layout = await PlotLayout.findOne({ shareSlug: String(slug || '').trim() });
    if (!layout) throw ApiError.notFound('Shared layout link not found');
    return this.getLayoutById(layout.id, viewer, plotFilters);
  },

  async adminDecideLayout(admin, layoutId, input = {}) {
    const errors = validateAdminLayoutDecision(input);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');

    layout.status = input.status;
    layout.rejectionReason =
      input.status === LAYOUT_STATUS.REJECTED ? String(input.reason || '').trim() : '';

    if (input.status === LAYOUT_STATUS.LIVE) {
      layout.approvedBy = admin.id;
      layout.approvedAt = new Date();
      if (layout.brochure) {
        await filesService.setModerationStatus(
          [layout.brochure],
          admin,
          MODERATION_STATUS.APPROVED,
          'Approved with layout',
        );
      }
    }

    await layout.save();

    await notificationService.create({
      userId: layout.seller,
      type: 'verification_update',
      title: `Plot layout "${layout.title}" marked ${input.status}`,
      body:
        input.status === LAYOUT_STATUS.LIVE
          ? 'Your plot layout is now live on UniiHub.'
          : layout.rejectionReason || `Status updated to ${input.status}.`,
      link: '/dashboard',
    });

    await auditService.record({
      actor: admin,
      action: `layout.admin_${input.status}`,
      targetType: 'PlotLayout',
      targetId: layout.id,
      summary: `Admin marked layout "${layout.title}" as ${input.status}`,
    });

    return this.getLayoutById(layout.id, admin);
  },

  async adminAddPlot(admin, layoutId, input = {}) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');

    const count = await Plot.countDocuments({ layout: layout._id });
    if (count >= MAX_PLOTS_PER_LAYOUT) {
      throw ApiError.badRequest(`Maximum ${MAX_PLOTS_PER_LAYOUT} plots allowed per layout`);
    }

    const errors = validatePlotInput(input);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const existing = await Plot.exists({
      layout: layout._id,
      plotNumber: String(input.plotNumber).trim(),
    });
    if (existing) {
      throw ApiError.conflict(`Plot number "${input.plotNumber}" already exists in this layout`);
    }

    const plot = await Plot.create({
      layout: layout._id,
      plotNumber: String(input.plotNumber).trim(),
      sizeSqFt: Number(input.sizeSqFt),
      facing: input.facing,
      price: Number(input.price),
      status: input.status || PLOT_STATUS.AVAILABLE,
      notes: String(input.notes || '').trim(),
      boundary: {
        type: 'Polygon',
        coordinates: [
          input.boundary.coordinates[0].map(([lng, lat]) => [Number(lng), Number(lat)]),
        ],
      },
    });

    await auditService.record({
      actor: admin,
      action: 'plot.created',
      targetType: 'Plot',
      targetId: plot.id,
      summary: `Added plot ${plot.plotNumber} to layout ${layout.title}`,
    });

    return this.getLayoutById(layout.id, admin);
  },

  async adminUpdatePlot(admin, layoutId, plotId, input = {}) {
    const errors = validatePlotInput(input, { partial: true });
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const plot = await Plot.findOne({ _id: plotId, layout: layoutId });
    if (!plot) throw ApiError.notFound('Plot not found');

    if (input.plotNumber !== undefined) plot.plotNumber = String(input.plotNumber).trim();
    if (input.sizeSqFt !== undefined) plot.sizeSqFt = Number(input.sizeSqFt);
    if (input.facing !== undefined) plot.facing = input.facing;
    if (input.price !== undefined) plot.price = Number(input.price);
    if (input.status !== undefined) plot.status = input.status;
    if (input.notes !== undefined) plot.notes = String(input.notes).trim();
    if (input.boundary !== undefined) {
      plot.boundary = {
        type: 'Polygon',
        coordinates: [
          input.boundary.coordinates[0].map(([lng, lat]) => [Number(lng), Number(lat)]),
        ],
      };
    }

    try {
      await plot.save();
    } catch (err) {
      if (err.code === 11000) {
        throw ApiError.conflict(`Plot number "${plot.plotNumber}" already exists in this layout`);
      }
      throw err;
    }

    await auditService.record({
      actor: admin,
      action: 'plot.updated',
      targetType: 'Plot',
      targetId: plot.id,
      summary: `Updated plot ${plot.plotNumber}`,
    });

    return this.getLayoutById(layoutId, admin);
  },

  async adminDeletePlot(admin, layoutId, plotId) {
    const plot = await Plot.findOneAndDelete({ _id: plotId, layout: layoutId });
    if (!plot) throw ApiError.notFound('Plot not found');

    await auditService.record({
      actor: admin,
      action: 'plot.deleted',
      targetType: 'Plot',
      targetId: plot.id,
      summary: `Deleted plot ${plot.plotNumber}`,
    });

    return this.getLayoutById(layoutId, admin);
  },

  async requestPlotHold(buyer, layoutId, plotId, input = {}) {
    await this.expireStalePlotHolds(layoutId);
    const errors = validatePlotHoldRequest(input);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const layout = await PlotLayout.findById(layoutId);
    if (!layout || layout.status !== LAYOUT_STATUS.LIVE || layout.isHiddenByConsent) {
      throw ApiError.notFound('Live plot layout not found');
    }
    if (String(layout.seller) === buyer.id) {
      throw ApiError.badRequest('Sellers can place holds directly without requesting');
    }

    const plot = await Plot.findOne({ _id: plotId, layout: layout._id });
    if (!plot) throw ApiError.notFound('Plot not found');
    if (plot.status !== PLOT_STATUS.AVAILABLE) {
      throw ApiError.badRequest(`Plot ${plot.plotNumber} is currently ${plot.status}`);
    }

    plot.hold.status = PLOT_HOLD_REQUEST_STATUS.REQUESTED;
    plot.hold.requestedBy = buyer.id;
    plot.hold.requestedAt = new Date();
    plot.hold.requestNote = String(input.note || '').trim();
    await plot.save();

    await notificationService.create({
      userId: layout.seller,
      type: 'enquiry_received',
      title: `Hold requested on Plot ${plot.plotNumber} (${layout.title})`,
      body: plot.hold.requestNote || 'A buyer requested a 24-hour timed hold on this plot.',
      link: '/dashboard',
      metadata: { layoutId: layout.id, plotId: plot.id },
    });

    return this.getLayoutById(layout.id, buyer);
  },

  async placeOrApproveHold(actor, layoutId, plotId, input = {}) {
    await this.expireStalePlotHolds(layoutId);
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    if (!isAdmin(actor) && !isLayoutSeller(actor, layout)) {
      throw ApiError.forbidden('Only the layout seller or admin can place or approve a plot hold');
    }

    const plot = await Plot.findOne({ _id: plotId, layout: layout._id });
    if (!plot) throw ApiError.notFound('Plot not found');
    if (![PLOT_STATUS.AVAILABLE, PLOT_STATUS.ON_HOLD].includes(plot.status)) {
      throw ApiError.badRequest(`Cannot place hold on a plot with status "${plot.status}"`);
    }

    const hoursRaw = Number(input.holdHours ?? layout.holdHours ?? env.plotHoldHours);
    const holdHours =
      Number.isFinite(hoursRaw) && hoursRaw >= 1 && hoursRaw <= 168 ? hoursRaw : env.plotHoldHours;

    const now = new Date();
    const expiresAt = new Date(now.getTime() + holdHours * 60 * 60 * 1000);
    const heldForUserId = input.heldByUserId || plot.hold?.requestedBy || actor.id;

    plot.status = PLOT_STATUS.ON_HOLD;
    plot.hold.status = PLOT_HOLD_REQUEST_STATUS.APPROVED;
    plot.hold.heldBy = heldForUserId;
    plot.hold.approvedBy = actor.id;
    plot.hold.startsAt = now;
    plot.hold.expiresAt = expiresAt;
    plot.hold.releasedAt = null;
    await plot.save();

    if (plot.hold.requestedBy && String(plot.hold.requestedBy) !== actor.id) {
      await notificationService.create({
        userId: plot.hold.requestedBy,
        type: 'enquiry_reply',
        title: `Plot ${plot.plotNumber} hold approved (${holdHours}h)`,
        body: `Your hold on Plot ${plot.plotNumber} in ${layout.title} is active until ${expiresAt.toLocaleString()}.`,
        link: `/layouts/${layout.id}`,
      });
    }

    await auditService.record({
      actor,
      action: 'plot.hold_placed',
      targetType: 'Plot',
      targetId: plot.id,
      summary: `Placed ${holdHours}h hold on plot ${plot.plotNumber} until ${expiresAt.toISOString()}`,
    });

    return this.getLayoutById(layout.id, actor);
  },

  async releaseHold(actor, layoutId, plotId) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    if (!isAdmin(actor) && !isLayoutSeller(actor, layout)) {
      throw ApiError.forbidden('Only the layout seller or admin can release a plot hold');
    }

    const plot = await Plot.findOne({ _id: plotId, layout: layout._id });
    if (!plot) throw ApiError.notFound('Plot not found');

    const prevRequester = plot.hold?.requestedBy;
    plot.status = PLOT_STATUS.AVAILABLE;
    plot.hold.status = PLOT_HOLD_REQUEST_STATUS.RELEASED;
    plot.hold.releasedAt = new Date();
    plot.hold.expiresAt = null;
    plot.hold.heldBy = null;
    await plot.save();

    if (prevRequester && String(prevRequester) !== actor.id) {
      await notificationService.create({
        userId: prevRequester,
        type: 'enquiry_reply',
        title: `Plot ${plot.plotNumber} hold released`,
        body: `Plot ${plot.plotNumber} in ${layout.title} is back to available status.`,
        link: `/layouts/${layout.id}`,
      });
    }

    await auditService.record({
      actor,
      action: 'plot.hold_released',
      targetType: 'Plot',
      targetId: plot.id,
      summary: `Released hold on plot ${plot.plotNumber}`,
    });

    return this.getLayoutById(layout.id, actor);
  },

  async sendEnquiry(buyer, layoutId, input = {}) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout || layout.status !== LAYOUT_STATUS.LIVE || layout.isHiddenByConsent) {
      throw ApiError.notFound('Live plot layout not found');
    }

    let plot = null;
    if (input.plotId) {
      plot = await Plot.findOne({ _id: input.plotId, layout: layout._id });
      if (!plot) throw ApiError.notFound('Plot not found in this layout');
    }

    return leadsService.createForLayoutPlot({ buyer, layout, plot, input });
  },

  async withdrawConsent(seller, layoutId) {
    const layout = await PlotLayout.findById(layoutId);
    if (!layout) throw ApiError.notFound('Plot layout not found');
    if (!isAdmin(seller) && !isLayoutSeller(seller, layout)) {
      throw ApiError.forbidden('You do not own this plot layout');
    }

    layout.isHiddenByConsent = true;
    layout.status = LAYOUT_STATUS.HIDDEN;
    layout.sellerConsent.withdrawnAt = new Date();
    await layout.save();

    await auditService.record({
      actor: seller,
      action: 'layout.consent_withdrawn',
      targetType: 'PlotLayout',
      targetId: layout.id,
      summary: `Withdrew contact-sharing consent for layout "${layout.title}"`,
    });

    return this.getLayoutById(layout.id, seller);
  },
};

// Register Phase 4 layout unlock target resolver
paymentsService.registerTargetResolver(UNLOCK_TARGET_TYPES.LAYOUT, {
  async checkAvailability(layoutId, buyerId) {
    const layout = await PlotLayout.findById(layoutId).populate('seller', 'isBlocked isActive');
    if (!layout) return { available: false, reason: 'Plot layout not found' };
    if (layout.status !== LAYOUT_STATUS.LIVE) {
      return { available: false, reason: `Layout is ${layout.status} and cannot be unlocked` };
    }
    if (layout.isHiddenByConsent || !layout.sellerConsent?.accepted) {
      return { available: false, reason: 'Seller contact-sharing consent is not active' };
    }
    if (layout.seller?.isBlocked || layout.seller?.isActive === false) {
      return { available: false, reason: 'Seller account is inactive or blocked' };
    }
    if (String(layout.seller?._id ?? layout.seller) === String(buyerId)) {
      return { available: false, reason: 'You cannot unlock your own layout' };
    }
    return {
      available: true,
      title: `${layout.title} (Full Layout Satellite Map & Contacts)`,
      sellerId: String(layout.seller?._id ?? layout.seller),
    };
  },

  async onUnlockGranted({ targetId, buyerId, sellerId }) {
    const layout = await PlotLayout.findById(targetId);
    if (!layout) return;
    await leadsService.recordPaidUnlock({
      layoutId: targetId,
      propertyTitle: layout.title,
      buyerId,
      sellerId,
    });
  },

  async onUnlockRevoked({ targetId, buyerId, reason }) {
    await notificationService.create({
      userId: buyerId,
      type: 'verification_update',
      title: 'Layout unlock access revoked after refund',
      body: reason || 'A full refund was processed, so satellite map and contact access was removed.',
      link: `/layouts/${targetId}`,
    });
  },
});
