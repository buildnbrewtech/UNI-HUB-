import { PLANS, PLAN_TIERS } from './plans.js';

export const LAYOUT_STATUS = Object.freeze({
  PENDING: 'pending',
  LIVE: 'live',
  ON_HOLD: 'on_hold',
  REJECTED: 'rejected',
  HIDDEN: 'hidden',
});

export const ALL_LAYOUT_STATUSES = Object.values(LAYOUT_STATUS);

export const PLOT_STATUS = Object.freeze({
  AVAILABLE: 'available',
  ON_HOLD: 'on_hold',
  SOLD: 'sold',
  RESERVED: 'reserved',
});

export const ALL_PLOT_STATUSES = Object.values(PLOT_STATUS);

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
