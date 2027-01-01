import { PLANS, PLAN_TIERS } from './plans.js';

export const LAYOUT_STATUS = Object.freeze({
  DRAFT: 'draft',
  PENDING: 'pending',
  LIVE: 'live',
  ON_HOLD: 'on_hold',
  REJECTED: 'rejected',
  HIDDEN: 'hidden',
});

export const PLOT_AREA_UNITS = Object.freeze({
  SQ_FT: 'sq_ft',
  SQ_YD: 'sq_yd',
  SQ_M: 'sq_m',
  ACRE: 'acre',
});

export const ALL_PLOT_AREA_UNITS = Object.values(PLOT_AREA_UNITS);

export function convertPlotAreaToSqFt(value, unit = PLOT_AREA_UNITS.SQ_FT) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  if (unit === PLOT_AREA_UNITS.SQ_YD) return Math.round(num * 9 * 100) / 100;
  if (unit === PLOT_AREA_UNITS.SQ_M) return Math.round(num * 10.7639 * 100) / 100;
  if (unit === PLOT_AREA_UNITS.ACRE) return Math.round(num * 43560 * 100) / 100;
  return Math.round(num * 100) / 100;
}

export const ALL_LAYOUT_STATUSES = Object.values(LAYOUT_STATUS);

export const PLOT_STATUS = Object.freeze({
  AVAILABLE: 'available',
  ON_HOLD: 'on_hold',
  RESERVED: 'reserved',
  BOOKED: 'booked',
  SOLD: 'sold',
  UNAVAILABLE: 'unavailable',
});

export const ALL_PLOT_STATUSES = Object.values(PLOT_STATUS);

export const MAPPING_WORKFLOW_STATUS = Object.freeze({
  DRAFT: 'draft',
  SUBMITTED: 'submitted',
  UNDER_REVIEW: 'under_review',
  DOCUMENTS_REQUIRED: 'documents_required',
  MAPPING_IN_PROGRESS: 'mapping_in_progress',
  MAPPING_COMPLETED: 'mapping_completed',
  PENDING_PROVIDER_REVIEW: 'pending_provider_review',
  APPROVED: 'approved',
  PUBLISHED: 'published',
  REJECTED: 'rejected',
});

export const ALL_MAPPING_WORKFLOW_STATUSES = Object.values(MAPPING_WORKFLOW_STATUS);

export const COMMON_AREA_TYPES = Object.freeze({
  ROAD: 'road',
  PARK: 'park',
  AMENITY: 'amenity',
  ENTRANCE: 'entrance',
  COMMON_SPACE: 'common_space',
});

export const ALL_COMMON_AREA_TYPES = Object.values(COMMON_AREA_TYPES);

export const PLOT_HOLD_REQUEST_STATUS = Object.freeze({
  NONE: 'none',
  REQUESTED: 'requested',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  RELEASED: 'released',
  EXPIRED: 'expired',
});

export const MAX_PLOTS_PER_LAYOUT = PLANS[PLAN_TIERS.PREMIUM].maxPlotsPerLayout; // 100
export const DEFAULT_PLOT_HOLD_HOURS = 24;
