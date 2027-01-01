import crypto from 'node:crypto';
import {
  CONSENT_TERMS_VERSION,
  CONTACT_UNLOCK_PRICE_INR,
  PAYMENT_ORDER_STATUS,
  PAYMENT_PURPOSES,
  PLANS,
  PLAN_TIERS,
  PREMIUM_PLAN_PRICE_INR,
  REFUND_STATUS,
  REFUND_TERMS,
  ROLES,
  UNLOCK_TARGET_TYPES,
  computeGstPricing,
  isSellerAccount,
  validateCreatePaymentOrder,
} from '@uniihub/shared';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';
import { auditService } from '../audit/audit.service.js';
import { emailService, notificationService } from '../notifications/index.js';
import { plansService } from '../plans/plan.service.js';
import { User } from '../users/user.model.js';
import { PaymentOrder } from './payment.model.js';
import {
  getRazorpayRuntimeConfig,
  razorpayAdapter,
  signCheckoutHmac,
} from './razorpay.adapter.js';
import { ContactUnlock } from './unlock.model.js';

const targetResolvers = new Map();
const isAdmin = (user) => Boolean(user?.roles?.includes(ROLES.ADMIN));

function currentGstRate() {
  const raw = Number(process.env.GST_RATE_PERCENT ?? env.gstRatePercent ?? 0);
  return Number.isFinite(raw) && raw >= 0 && raw <= 100 ? raw : 0;
}

function generateReceiptNumber() {
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `UH-${day}-${rand}`;
}

export const paymentsService = {
  registerTargetResolver(targetType, resolver) {
    targetResolvers.set(targetType, resolver);
  },

  getPricingSummary() {
    const gstRate = currentGstRate();
    const cfg = getRazorpayRuntimeConfig();
    return {
      gstRatePercent: gstRate,
      contactUnlock: computeGstPricing(CONTACT_UNLOCK_PRICE_INR, gstRate),
      premiumPlan: {
        ...computeGstPricing(PREMIUM_PLAN_PRICE_INR, gstRate),
        durationDays: PLANS[PLAN_TIERS.PREMIUM].durationDays,
      },
      termsVersion: CONSENT_TERMS_VERSION,
      refundTerms: REFUND_TERMS,
      providerMode: cfg.devSimulator ? 'dev_simulator' : 'razorpay',
    };
  },

  async hasActiveUnlock({ userId, targetType = UNLOCK_TARGET_TYPES.PROPERTY, targetId }) {
    if (!userId || !targetId) return false;
    const found = await ContactUnlock.exists({
      user: userId,
      targetType,
      targetId: String(targetId),
      status: 'active',
    });
    return Boolean(found);
  },

  async getActiveUnlockedBuyerSet({ targetType = UNLOCK_TARGET_TYPES.PROPERTY, targetIds = [] }) {
    const map = new Map();
    if (!targetIds.length) return map;
    const docs = await ContactUnlock.find({
      targetType,
      targetId: { $in: targetIds.map(String) },
      status: 'active',
    }).select('user targetId');

    for (const d of docs) {
      const key = String(d.targetId);
      if (!map.has(key)) map.set(key, new Set());
      map.get(key).add(String(d.user));
    }
    return map;
  },

  async createOrder(user, input = {}) {
    const errors = validateCreatePaymentOrder(input);
    if (Object.keys(errors).length > 0) {
      throw ApiError.badRequest('Validation failed', errors);
    }

    const gstRate = currentGstRate();
    const cfg = getRazorpayRuntimeConfig();
    const currentProviderMode = cfg.devSimulator ? 'dev_simulator' : 'razorpay';

    let pricing;
    let targetType = '';
    let targetId = '';
    let targetTitle = '';
    let sellerId = null;
    let buyerConsent = { accepted: false, acceptedAt: null, termsVersion: '' };

    if (input.purpose === PAYMENT_PURPOSES.PREMIUM_PLAN) {
      if (!isSellerAccount(user)) {
        throw ApiError.forbidden('Premium plan can only be purchased by owner or broker accounts');
      }
      pricing = computeGstPricing(PREMIUM_PLAN_PRICE_INR, gstRate);
      targetTitle = `UniiHub Premium Plan (${PLANS[PLAN_TIERS.PREMIUM].durationDays} days)`;
    } else {
      targetType = input.targetType || UNLOCK_TARGET_TYPES.PROPERTY;
      targetId = String(input.targetId).trim();

      const resolver = targetResolvers.get(targetType);
      if (!resolver) {
        throw ApiError.badRequest(`Unsupported unlock target type: ${targetType}`);
      }

      // Prevent double payment when already unlocked
      if (await this.hasActiveUnlock({ userId: user.id, targetType, targetId })) {
        throw ApiError.conflict('You have already unlocked this listing');
      }

      const availability = await resolver.checkAvailability(targetId, user.id);
      if (!availability.available) {
        throw ApiError.badRequest(
          availability.reason || 'This listing is not available for contact unlock',
        );
      }

      pricing = computeGstPricing(CONTACT_UNLOCK_PRICE_INR, gstRate);
      targetTitle = availability.title || 'Property Contact & Location Unlock';
      sellerId = availability.sellerId || null;
      buyerConsent = {
        accepted: true,
        acceptedAt: new Date(),
        termsVersion: CONSENT_TERMS_VERSION,
      };

      // Reuse an existing recent open order (created < 15m ago) to prevent accidental double checkout
      const recentCutoff = new Date(Date.now() - 15 * 60 * 1000);
      const existingOpen = await PaymentOrder.findOne({
        user: user.id,
        purpose: PAYMENT_PURPOSES.CONTACT_UNLOCK,
        targetType,
        targetId,
        status: PAYMENT_ORDER_STATUS.CREATED,
        fulfillmentStatus: 'pending',
        totalPaise: pricing.totalPaise,
        providerMode: currentProviderMode,
        createdAt: { $gte: recentCutoff },
      });

      if (existingOpen) {
        return {
          order: existingOpen,
          checkout: {
            keyId: cfg.devSimulator ? 'rzp_test_dev_simulator' : cfg.keyId,
            razorpayOrderId: existingOpen.razorpayOrderId,
            amountPaise: existingOpen.totalPaise,
            currency: existingOpen.currency,
            providerMode: existingOpen.providerMode,
            pricing,
            refundTerms: REFUND_TERMS,
          },
        };
      }
    }

    const rzpOrder = await razorpayAdapter.createOrder({
      amountPaise: pricing.totalPaise,
      currency: pricing.currency,
      receipt: `rcpt_${Date.now()}_${user.id.slice(-6)}`,
      notes: {
        purpose: input.purpose,
        userId: user.id,
        targetType,
        targetId,
      },
    });

    const order = await PaymentOrder.create({
      user: user.id,
      seller: sellerId,
      purpose: input.purpose,
      targetType,
      targetId,
      targetTitle,
      currency: pricing.currency,
      basePaise: pricing.basePaise,
      gstRatePercent: pricing.gstRatePercent,
      gstPaise: pricing.gstPaise,
      totalPaise: pricing.totalPaise,
      buyerConsent,
      razorpayOrderId: rzpOrder.id,
      providerMode: rzpOrder.providerMode,
      status: PAYMENT_ORDER_STATUS.CREATED,
      fulfillmentStatus: 'pending',
    });

    return {
      order,
      checkout: {
        keyId: rzpOrder.keyId,
        razorpayOrderId: order.razorpayOrderId,
        amountPaise: order.totalPaise,
        currency: order.currency,
        providerMode: order.providerMode,
        pricing,
        refundTerms: REFUND_TERMS,
      },
    };
  },

  /**
   * Dev/test helper ONLY when RAZORPAY_KEY_ID is not configured and NODE_ENV !== 'production'.
   */
  async buildDevSimulationCredentials(user, { razorpayOrderId }) {
    if (env.isProduction) {
      throw ApiError.forbidden('Payment simulation is disabled in production');
    }
    const order = await PaymentOrder.findOne({ razorpayOrderId });
    if (!order) throw ApiError.notFound('Order not found');
    if (String(order.user) !== user.id) throw ApiError.forbidden();
    if (order.providerMode !== 'dev_simulator') {
      throw ApiError.badRequest('Order uses real Razorpay test/live keys; use Razorpay Checkout');
    }

    const razorpayPaymentId = `pay_devsim_${crypto.randomBytes(8).toString('hex')}`;
    const razorpaySignature = signCheckoutHmac(
      order.razorpayOrderId,
      razorpayPaymentId,
      env.jwtSecret,
    );
    return {
      razorpayOrderId: order.razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    };
  },

  async verifyCheckout(user, { razorpayOrderId, razorpayPaymentId, razorpaySignature } = {}) {
    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      throw ApiError.badRequest(
        'razorpayOrderId, razorpayPaymentId, and razorpaySignature are required',
      );
    }

    const order = await PaymentOrder.findOne({ razorpayOrderId });
    if (!order) throw ApiError.notFound('Payment order not found');
    if (String(order.user) !== user.id) {
      throw ApiError.forbidden('This payment order belongs to another user');
    }

    const validSig = razorpayAdapter.verifyCheckoutSignature({
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      providerMode: order.providerMode,
    });
    if (!validSig) {
      throw ApiError.badRequest('Invalid Razorpay payment signature');
    }

    const authoritativePayment = await razorpayAdapter.fetchPayment(razorpayPaymentId, {
      providerMode: order.providerMode,
      expectedOrder: order,
    });

    return this.fulfillAuthoritativePayment(order, authoritativePayment, { fromWebhook: false });
  },

  async handleWebhook({ rawBody, signatureHeader, eventIdHeader, parsedBody }) {
    if (!razorpayAdapter.verifyWebhookSignature({ rawBody, signatureHeader })) {
      throw ApiError.badRequest('Invalid Razorpay webhook signature');
    }

    const event = parsedBody?.event || '';
    const eventKey =
      eventIdHeader ||
      crypto.createHash('sha256').update(rawBody).digest('hex');

    if (event === 'payment.captured') {
      const paymentEntity = parsedBody?.payload?.payment?.entity;
      if (!paymentEntity?.order_id || !paymentEntity?.id) {
        throw ApiError.badRequest('Malformed payment.captured webhook payload');
      }
      const order = await PaymentOrder.findOne({
        razorpayOrderId: paymentEntity.order_id,
      }).select('+processedWebhookEvents');

      if (!order) {
        return { acknowledged: true, ignored: 'unknown_order' };
      }
      if (order.processedWebhookEvents?.includes(eventKey)) {
        return { acknowledged: true, duplicateEvent: true, orderId: order.id };
      }

      const outcome = await this.fulfillAuthoritativePayment(order, paymentEntity, {
        fromWebhook: true,
        eventKey,
      });
      return { acknowledged: true, ...outcome };
    }

    if (event === 'payment.failed') {
      const paymentEntity = parsedBody?.payload?.payment?.entity;
      if (paymentEntity?.order_id) {
        const failedOrder = await PaymentOrder.findOneAndUpdate(
          {
            razorpayOrderId: paymentEntity.order_id,
            status: PAYMENT_ORDER_STATUS.CREATED,
          },
          {
            $set: { status: PAYMENT_ORDER_STATUS.FAILED },
            $addToSet: { processedWebhookEvents: eventKey },
          },
          { returnDocument: 'after' },
        );
        if (failedOrder) {
          const payer = await User.findById(failedOrder.user).select('name email');
          if (payer?.email) {
            await emailService.sendTemplateEmailSafe({
              toEmail: payer.email,
              toName: payer.name,
              template: 'payment_status',
              variables: {
                name: payer.name,
                subject: 'Payment Failed — UniiHub',
                heading: 'Your payment could not be completed',
                message:
                  'Your recent payment attempt failed. No access or subscription was activated and no charges were captured.',
                details: [
                  { label: 'Order ID', value: failedOrder.razorpayOrderId },
                  { label: 'Amount', value: `₹${(failedOrder.totalPaise / 100).toFixed(2)}` },
                ],
                ctaLabel: 'Try Again',
                ctaUrl: '/dashboard',
              },
              dedupeKey: `payment:failed:${failedOrder.id}`,
              tags: ['payment'],
            });
          }
        }
      }
      return { acknowledged: true };
    }

    if (event === 'refund.processed' || event === 'payment.refunded') {
      const refundEntity = parsedBody?.payload?.refund?.entity;
      const paymentEntity = parsedBody?.payload?.payment?.entity;
      const paymentId = refundEntity?.payment_id || paymentEntity?.id;
      if (!paymentId) return { acknowledged: true, ignored: 'no_payment_id' };

      const order = await PaymentOrder.findOne({ razorpayPaymentId: paymentId }).select(
        '+processedWebhookEvents',
      );
      if (!order) return { acknowledged: true, ignored: 'unknown_payment' };
      if (order.processedWebhookEvents?.includes(eventKey)) {
        return { acknowledged: true, duplicateEvent: true, orderId: order.id };
      }

      const refundAmount = Number(
        refundEntity?.amount ?? paymentEntity?.amount_refunded ?? order.totalPaise,
      );
      await this.applyRefundOutcome(order, {
        refundAmountPaise: refundAmount,
        razorpayRefundId: refundEntity?.id || 'rfnd_webhook',
        actor: null,
        reason: 'Refund processed via Razorpay webhook',
        eventKey,
        isCumulativeTotal: !refundEntity?.amount && Boolean(paymentEntity?.amount_refunded),
      });
      return { acknowledged: true, refunded: true, orderId: order.id };
    }

    return { acknowledged: true, ignored: event || 'unhandled_event' };
  },

  /**
   * Core idempotent fulfillment: grants access strictly ONCE, ONLY when
   * payment.status === 'captured', payment.order_id === order.razorpayOrderId,
   * and payment.amount === order.totalPaise.
   */
  async fulfillAuthoritativePayment(
    order,
    paymentEntity,
    { fromWebhook = false, eventKey = '' } = {},
  ) {
    if (paymentEntity.order_id !== order.razorpayOrderId) {
      throw ApiError.badRequest('Payment order_id does not match order');
    }

    if (
      paymentEntity.currency !== order.currency ||
      Number(paymentEntity.amount) !== order.totalPaise
    ) {
      if (paymentEntity.status === 'captured') {
        await PaymentOrder.updateOne(
          { _id: order._id },
          {
            $set: {
              status: PAYMENT_ORDER_STATUS.CAPTURED,
              razorpayPaymentId: paymentEntity.id,
              fulfillmentStatus: 'refund_flagged',
              refundStatus: REFUND_STATUS.FLAGGED,
              refundReason: `Captured amount mismatch (got ${paymentEntity.amount} ${paymentEntity.currency}, expected ${order.totalPaise} ${order.currency})`,
            },
          },
        );
        await auditService.record({
          action: 'payment.amount_mismatch_flagged',
          targetType: 'PaymentOrder',
          targetId: order.id,
          summary: `Payment amount mismatch on order ${order.razorpayOrderId}; access denied & flagged for refund`,
        });
      }
      throw ApiError.badRequest('Captured payment amount or currency does not match order');
    }

    if (paymentEntity.status !== 'captured') {
      if (fromWebhook) {
        return { order, granted: false, reason: `status_${paymentEntity.status}` };
      }
      throw ApiError.badRequest(
        `Payment is not captured (current status: ${paymentEntity.status}). Access is granted only after capture.`,
      );
    }

    const now = new Date();
    const claimed = await PaymentOrder.findOneAndUpdate(
      { _id: order._id, fulfillmentStatus: 'pending' },
      {
        $set: {
          fulfillmentStatus: 'processing',
          status: PAYMENT_ORDER_STATUS.CAPTURED,
          razorpayPaymentId: paymentEntity.id,
          paidAt: now,
          receiptNumber: order.receiptNumber || generateReceiptNumber(),
        },
        ...(eventKey ? { $addToSet: { processedWebhookEvents: eventKey } } : {}),
      },
      { returnDocument: 'after' },
    );

    if (!claimed) {
      const existing = await PaymentOrder.findById(order._id);
      if (eventKey) {
        await PaymentOrder.updateOne(
          { _id: order._id },
          { $addToSet: { processedWebhookEvents: eventKey } },
        );
      }
      return {
        order: existing,
        alreadyProcessed: true,
        granted: existing.fulfillmentStatus === 'fulfilled',
        refundFlagged: existing.fulfillmentStatus === 'refund_flagged',
      };
    }

    if (claimed.purpose === PAYMENT_PURPOSES.PREMIUM_PLAN) {
      const durationDays = PLANS[PLAN_TIERS.PREMIUM].durationDays;
      const grant = await plansService.grantPaidPremium(String(claimed.user), durationDays);
      claimed.fulfillmentStatus = 'fulfilled';
      claimed.grantedPlanDays = durationDays;
      await claimed.save();

      await notificationService.create({
        userId: String(claimed.user),
        type: 'verification_update',
        title: grant.wasEarlyRenewal
          ? 'Premium plan renewed (+30 days added)'
          : 'Premium plan activated',
        body: `Your Premium benefits are active until ${grant.expiresAt.toLocaleDateString()}. Receipt: ${claimed.receiptNumber}`,
        link: '/dashboard',
      });

      const subscriber = await User.findById(claimed.user).select('name email');
      if (subscriber?.email) {
        await emailService.sendTemplateEmailSafe({
          toEmail: subscriber.email,
          toName: subscriber.name,
          template: 'payment_status',
          variables: {
            name: subscriber.name,
            subject: grant.wasEarlyRenewal
              ? 'Premium Subscription Renewed — UniiHub'
              : 'Premium Subscription Activated — UniiHub',
            heading: grant.wasEarlyRenewal
              ? 'Your Premium plan has been renewed'
              : 'Your Premium plan is now active',
            message: `Payment of ₹${(claimed.totalPaise / 100).toFixed(2)} was captured. Your Premium plan benefits are active until ${grant.expiresAt.toLocaleDateString()}.`,
            details: [
              { label: 'Receipt Number', value: claimed.receiptNumber },
              { label: 'Amount Paid', value: `₹${(claimed.totalPaise / 100).toFixed(2)}` },
              { label: 'Valid Until', value: grant.expiresAt.toLocaleDateString() },
            ],
            ctaLabel: 'Open Dashboard',
            ctaUrl: '/dashboard',
          },
          dedupeKey: `payment:premium:${claimed.id}`,
          tags: ['payment', 'subscription'],
        });
      }

      await auditService.record({
        actor: { id: String(claimed.user), roles: [] },
        action: 'payment.premium_fulfilled',
        targetType: 'PaymentOrder',
        targetId: claimed.id,
        summary: `Fulfilled Premium purchase (${grant.wasEarlyRenewal ? 'early renewal +30d' : '30d'})`,
        metadata: { razorpayPaymentId: claimed.razorpayPaymentId, expiresAt: grant.expiresAt },
      });

      return {
        order: claimed,
        granted: true,
        wasEarlyRenewal: grant.wasEarlyRenewal,
        expiresAt: grant.expiresAt,
      };
    }

    // ---------- CONTACT_UNLOCK fulfillment ----------
    const resolver = targetResolvers.get(claimed.targetType);
    const alreadyActive = await this.hasActiveUnlock({
      userId: String(claimed.user),
      targetType: claimed.targetType,
      targetId: claimed.targetId,
    });

    const availability = resolver
      ? await resolver.checkAvailability(claimed.targetId, String(claimed.user))
      : { available: false, reason: 'Unlock target resolver unavailable' };

    if (alreadyActive || !availability.available) {
      const flagReason = alreadyActive
        ? 'Duplicate captured payment for an already-unlocked listing'
        : availability.reason || 'Listing became unavailable before payment capture completed';

      claimed.fulfillmentStatus = 'refund_flagged';
      claimed.refundStatus = REFUND_STATUS.FLAGGED;
      claimed.refundReason = flagReason;
      await claimed.save();

      await notificationService.create({
        userId: String(claimed.user),
        type: 'verification_update',
        title: 'Refund flagged for unavailable listing',
        body: `Your payment (${claimed.receiptNumber}) was captured after the listing became unavailable. Contacts were not revealed and a full refund has been flagged.`,
        link: '/dashboard',
      });

      await auditService.record({
        action: 'payment.refund_flagged',
        targetType: 'PaymentOrder',
        targetId: claimed.id,
        summary: `Flagged payment ${claimed.razorpayPaymentId} for refund: ${flagReason}`,
        metadata: { targetType: claimed.targetType, targetId: claimed.targetId },
      });

      return {
        order: claimed,
        granted: false,
        refundFlagged: true,
        reason: flagReason,
      };
    }

    try {
      await ContactUnlock.create({
        user: claimed.user,
        seller: availability.sellerId,
        targetType: claimed.targetType,
        targetId: claimed.targetId,
        paymentOrder: claimed._id,
        status: 'active',
        buyerConsent: {
          accepted: true,
          acceptedAt: claimed.buyerConsent?.acceptedAt || now,
          termsVersion: claimed.buyerConsent?.termsVersion || CONSENT_TERMS_VERSION,
        },
        unlockedAt: now,
      });
    } catch (err) {
      if (err.code === 11000) {
        // Concurrent second order captured for the exact same (user, targetType, targetId)
        claimed.fulfillmentStatus = 'refund_flagged';
        claimed.refundStatus = REFUND_STATUS.FLAGGED;
        claimed.refundReason = 'Concurrent duplicate payment for already-unlocked listing';
        await claimed.save();
        return {
          order: claimed,
          granted: false,
          refundFlagged: true,
          reason: claimed.refundReason,
        };
      }
      throw err;
    }

    claimed.seller = availability.sellerId;
    claimed.fulfillmentStatus = 'fulfilled';
    await claimed.save();

    if (resolver.onUnlocked) {
      await resolver.onUnlocked({
        targetId: claimed.targetId,
        buyerId: String(claimed.user),
        sellerId: String(availability.sellerId),
        order: claimed,
      });
    }

    const buyerUser = await User.findById(claimed.user).select('name email');
    if (buyerUser?.email) {
      await emailService.sendTemplateEmailSafe({
        toEmail: buyerUser.email,
        toName: buyerUser.name,
        template: 'payment_status',
        variables: {
          name: buyerUser.name,
          subject: 'Contact & Location Unlocked — UniiHub',
          heading: 'Payment successful & contact access unlocked',
          message:
            'Your payment has been verified. Exact location, map access, and verified seller contact details are now unlocked on the listing page.',
          details: [
            { label: 'Receipt Number', value: claimed.receiptNumber },
            { label: 'Amount Paid', value: `₹${(claimed.totalPaise / 100).toFixed(2)}` },
            { label: 'Unlocked Target', value: `${claimed.targetType} (${claimed.targetId})` },
          ],
          ctaLabel: 'View Unlocked Listing',
          ctaUrl:
            claimed.targetType === UNLOCK_TARGET_TYPES.LAYOUT
              ? `/layouts/${claimed.targetId}`
              : `/properties/${claimed.targetId}`,
        },
        dedupeKey: `payment:unlock:${claimed.id}`,
        tags: ['payment', 'unlock'],
      });
    }

    await auditService.record({
      actor: { id: String(claimed.user), roles: [] },
      action: 'payment.unlock_fulfilled',
      targetType: 'PaymentOrder',
      targetId: claimed.id,
      summary: `Granted contact & location unlock on ${claimed.targetType}:${claimed.targetId}`,
      metadata: { razorpayPaymentId: claimed.razorpayPaymentId },
    });

    return {
      order: claimed,
      granted: true,
      refundFlagged: false,
    };
  },

  async adminRefundOrder(admin, orderId, { amountPaise, reason = 'Refunded by administrator' } = {}) {
    const order = await PaymentOrder.findById(orderId);
    if (!order) throw ApiError.notFound('Payment order not found');
    if (
      ![PAYMENT_ORDER_STATUS.CAPTURED, PAYMENT_ORDER_STATUS.PARTIALLY_REFUNDED].includes(
        order.status,
      ) ||
      !order.razorpayPaymentId
    ) {
      throw ApiError.badRequest('Only captured payments can be refunded');
    }

    const remaining = order.totalPaise - (order.refundedPaise || 0);
    if (remaining <= 0) {
      throw ApiError.badRequest('This payment has already been refunded in full');
    }

    const refundPaise = amountPaise !== undefined ? Math.round(Number(amountPaise)) : remaining;
    if (!Number.isFinite(refundPaise) || refundPaise < 1 || refundPaise > remaining) {
      throw ApiError.badRequest(`Refund amount must be between 1 and ${remaining} paise`);
    }

    const rzpRefund = await razorpayAdapter.refundPayment(order.razorpayPaymentId, {
      amountPaise: refundPaise,
      notes: { orderId: order.id, reason: String(reason).trim() },
      providerMode: order.providerMode,
    });

    return this.applyRefundOutcome(order, {
      refundAmountPaise: refundPaise,
      razorpayRefundId: rzpRefund.id,
      actor: admin,
      reason: String(reason).trim(),
    });
  },

  async applyRefundOutcome(
    order,
    {
      refundAmountPaise,
      razorpayRefundId,
      actor = null,
      reason = '',
      eventKey = '',
      isCumulativeTotal = false,
    },
  ) {
    const nextRefunded = isCumulativeTotal
      ? Math.min(order.totalPaise, refundAmountPaise)
      : Math.min(order.totalPaise, (order.refundedPaise || 0) + refundAmountPaise);

    const isFullRefund = nextRefunded >= order.totalPaise;
    const wasFulfilled = order.fulfillmentStatus === 'fulfilled';

    order.refundedPaise = nextRefunded;
    order.razorpayRefundId = razorpayRefundId || order.razorpayRefundId;
    order.refundReason = reason || order.refundReason;
    if (eventKey) {
      order.processedWebhookEvents = [...(order.processedWebhookEvents || []), eventKey];
    }

    if (isFullRefund) {
      order.status = PAYMENT_ORDER_STATUS.REFUNDED;
      order.refundStatus = REFUND_STATUS.REFUNDED;
      order.refundedAt = new Date();

      if (wasFulfilled) {
        order.fulfillmentStatus = 'revoked';

        if (order.purpose === PAYMENT_PURPOSES.CONTACT_UNLOCK) {
          await ContactUnlock.updateMany(
            { paymentOrder: order._id, status: 'active' },
            {
              $set: {
                status: 'revoked',
                revokedAt: new Date(),
                revokeReason: reason || 'Payment refunded in full',
              },
            },
          );
          const resolver = targetResolvers.get(order.targetType);
          await resolver?.onRevoked?.({
            targetId: order.targetId,
            buyerId: String(order.user),
            sellerId: order.seller ? String(order.seller) : null,
            order,
          });
        } else if (order.purpose === PAYMENT_PURPOSES.PREMIUM_PLAN) {
          await plansService.revokePaidPremiumDays(
            String(order.user),
            order.grantedPlanDays || PLANS[PLAN_TIERS.PREMIUM].durationDays,
          );
        }
      } else if (order.fulfillmentStatus === 'refund_flagged') {
        order.fulfillmentStatus = 'revoked';
      }
    } else {
      order.status = PAYMENT_ORDER_STATUS.PARTIALLY_REFUNDED;
      order.refundStatus = REFUND_STATUS.PARTIAL;
    }

    await order.save();

    await notificationService.create({
      userId: String(order.user),
      type: 'verification_update',
      title: isFullRefund ? 'Full refund processed' : 'Partial refund processed',
      body: `₹${(nextRefunded / 100).toFixed(2)} refunded on order ${order.receiptNumber || order.razorpayOrderId}.${isFullRefund && wasFulfilled ? ' Associated access has been removed.' : ''}`,
      link: '/dashboard',
    });

    const refundUser = await User.findById(order.user).select('name email');
    if (refundUser?.email) {
      await emailService.sendTemplateEmailSafe({
        toEmail: refundUser.email,
        toName: refundUser.name,
        template: 'payment_status',
        variables: {
          name: refundUser.name,
          subject: isFullRefund
            ? 'Full Refund Processed — UniiHub'
            : 'Partial Refund Processed — UniiHub',
          heading: isFullRefund ? 'Your full refund is processed' : 'Your partial refund is processed',
          message: `A refund of ₹${(nextRefunded / 100).toFixed(2)} has been processed for order ${order.receiptNumber || order.razorpayOrderId}.${isFullRefund && wasFulfilled ? ' Associated unlock or plan access has been removed.' : ''}`,
          details: [
            { label: 'Order / Receipt', value: order.receiptNumber || order.razorpayOrderId },
            { label: 'Refunded Amount', value: `₹${(nextRefunded / 100).toFixed(2)}` },
            ...(reason ? [{ label: 'Reason', value: reason }] : []),
          ],
          ctaLabel: 'View Payment History',
          ctaUrl: '/dashboard',
        },
        dedupeKey: `payment:refund:${order.id}:${nextRefunded}`,
        tags: ['payment', 'refund'],
      });
    }

    await auditService.record({
      actor,
      action: isFullRefund ? 'payment.refunded_full' : 'payment.refunded_partial',
      targetType: 'PaymentOrder',
      targetId: order.id,
      summary: `${isFullRefund ? 'Full' : 'Partial'} refund (${nextRefunded} paise) on ${order.razorpayOrderId}`,
      metadata: { razorpayRefundId, reason, revokedAccess: isFullRefund && wasFulfilled },
    });

    return order;
  },

  listForUser(userId) {
    return PaymentOrder.find({ user: userId }).sort({ createdAt: -1 }).limit(100);
  },

  async getReceipt(orderId, viewer) {
    const order = await PaymentOrder.findById(orderId).populate('user', 'name email phone');
    if (!order) throw ApiError.notFound('Payment record not found');

    const ownerUserId = String(order.user?._id ?? order.user);
    if (ownerUserId !== viewer.id && !isAdmin(viewer)) {
      throw ApiError.forbidden('You can only view your own payment receipts');
    }
    if (!order.paidAt) {
      throw ApiError.badRequest('Receipt is available only after payment capture');
    }

    return {
      id: order.id,
      receiptNumber: order.receiptNumber,
      issuedAt: order.paidAt,
      purpose: order.purpose,
      description:
        order.targetTitle ||
        (order.purpose === PAYMENT_PURPOSES.PREMIUM_PLAN
          ? 'UniiHub Premium Plan (30 Days)'
          : 'Property Contact & Exact Location Unlock'),
      payer: {
        name: order.user?.name || '',
        email: order.user?.email || '',
        phone: order.user?.phone || '',
      },
      currency: order.currency,
      baseInr: order.basePaise / 100,
      gstRatePercent: order.gstRatePercent,
      gstInr: order.gstPaise / 100,
      totalInr: order.totalPaise / 100,
      razorpayOrderId: order.razorpayOrderId,
      razorpayPaymentId: order.razorpayPaymentId,
      status: order.status,
      fulfillmentStatus: order.fulfillmentStatus,
      refundStatus: order.refundStatus,
      refundedInr: (order.refundedPaise || 0) / 100,
      refundReason: order.refundReason,
      refundedAt: order.refundedAt,
    };
  },

  adminListOrders({ status, refundFlagged } = {}) {
    const filter = {};
    if (status && status !== 'all') filter.status = status;
    if (refundFlagged === 'true' || refundFlagged === true) {
      filter.refundStatus = REFUND_STATUS.FLAGGED;
    }
    return PaymentOrder.find(filter)
      .sort({ createdAt: -1 })
      .limit(150)
      .populate('user', 'name email phone roles');
  },
};
