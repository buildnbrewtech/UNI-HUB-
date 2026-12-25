import { PLANS, PLAN_TIERS } from './plans.js';

export const PAYMENT_PURPOSES = Object.freeze({
  CONTACT_UNLOCK: 'contact_unlock',
  PREMIUM_PLAN: 'premium_plan',
});

export const ALL_PAYMENT_PURPOSES = Object.values(PAYMENT_PURPOSES);

export const UNLOCK_TARGET_TYPES = Object.freeze({
  PROPERTY: 'property',
  LAYOUT: 'layout',
});

export const ALL_UNLOCK_TARGET_TYPES = Object.values(UNLOCK_TARGET_TYPES);

export const CONTACT_UNLOCK_PRICE_INR = 199;
export const PREMIUM_PLAN_PRICE_INR = PLANS[PLAN_TIERS.PREMIUM].priceInr; // 999

export const PAYMENT_ORDER_STATUS = Object.freeze({
  CREATED: 'created',
  CAPTURED: 'captured',
  FAILED: 'failed',
  REFUNDED: 'refunded',
  PARTIALLY_REFUNDED: 'partially_refunded',
});

export const REFUND_STATUS = Object.freeze({
  NONE: 'none',
  FLAGGED: 'flagged',
  REFUNDED: 'refunded',
  PARTIAL: 'partial',
});

export const REFUND_TERMS = Object.freeze([
  'All amounts are set on the server in INR. Applicable GST is shown before checkout.',
  'Access is granted once, strictly after Razorpay confirms a captured payment matching the order and amount.',
  'If a property becomes unavailable (sold, rented, hidden, or blocked) while payment is in progress, contacts remain hidden and your payment is automatically flagged for a 100% refund.',
  'Approved full refunds immediately remove unlocked contact/location access or the corresponding 30-day Premium period.',
  'Early renewal of an active Premium plan adds 30 days to your existing expiry date.',
]);

/**
 * Computes base amount, GST amount, and total payable in paise & INR.
 */
export function computeGstPricing(baseInr, gstRatePercent = 0) {
  const rate = Number(gstRatePercent) || 0;
  const basePaise = Math.round(Number(baseInr) * 100);
  const gstPaise = Math.round((basePaise * rate) / 100);
  const totalPaise = basePaise + gstPaise;

  return {
    currency: 'INR',
    baseInr: basePaise / 100,
    basePaise,
    gstRatePercent: rate,
    gstInr: gstPaise / 100,
    gstPaise,
    totalInr: totalPaise / 100,
    totalPaise,
  };
}

export function validateCreatePaymentOrder(input = {}) {
  const errors = {};
  if (!ALL_PAYMENT_PURPOSES.includes(input.purpose)) {
    errors.purpose = `purpose must be one of: ${ALL_PAYMENT_PURPOSES.join(', ')}`;
    return errors;
  }

  if (input.purpose === PAYMENT_PURPOSES.CONTACT_UNLOCK) {
    const targetType = input.targetType || UNLOCK_TARGET_TYPES.PROPERTY;
    if (!ALL_UNLOCK_TARGET_TYPES.includes(targetType)) {
      errors.targetType = `targetType must be one of: ${ALL_UNLOCK_TARGET_TYPES.join(', ')}`;
    }
    if (!input.targetId || typeof input.targetId !== 'string') {
      errors.targetId = 'targetId is required for contact unlock';
    }
    if (input.buyerConsent !== true) {
      errors.buyerConsent =
        'You must consent to sharing your contact details with the seller upon unlock';
    }
  }

  return errors;
}
