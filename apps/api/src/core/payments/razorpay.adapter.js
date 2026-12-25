import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';

export function getRazorpayRuntimeConfig() {
  const keyId = process.env.RAZORPAY_KEY_ID ?? env.razorpay.keyId;
  const keySecret = process.env.RAZORPAY_KEY_SECRET ?? env.razorpay.keySecret;
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET ?? env.razorpay.webhookSecret;
  const apiBaseUrl = (
    process.env.RAZORPAY_API_BASE_URL ||
    env.razorpay.apiBaseUrl ||
    'https://api.razorpay.com/v1'
  ).replace(/\/+$/, '');
  const enabled = Boolean(keyId && keySecret);
  const devSimulator = !env.isProduction && !enabled;

  return { keyId, keySecret, webhookSecret, apiBaseUrl, enabled, devSimulator };
}

function basicAuthHeader(keyId, keySecret) {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`, 'utf8').toString('base64')}`;
}

function safeHexEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

export function signCheckoutHmac(orderId, paymentId, secret) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`, 'utf8')
    .digest('hex');
}

export function signWebhookHmac(rawBodyBuffer, webhookSecret) {
  return crypto.createHmac('sha256', webhookSecret).update(rawBodyBuffer).digest('hex');
}

export const razorpayAdapter = {
  async createOrder({ amountPaise, currency = 'INR', receipt, notes = {} }) {
    const cfg = getRazorpayRuntimeConfig();

    if (cfg.devSimulator) {
      return {
        id: `order_devsim_${crypto.randomBytes(8).toString('hex')}`,
        amount: amountPaise,
        currency,
        status: 'created',
        providerMode: 'dev_simulator',
        keyId: 'rzp_test_dev_simulator',
      };
    }

    if (!cfg.enabled) {
      throw new ApiError(500, 'Razorpay credentials are not configured');
    }

    const res = await fetch(`${cfg.apiBaseUrl}/orders`, {
      method: 'POST',
      headers: {
        Authorization: basicAuthHeader(cfg.keyId, cfg.keySecret),
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency,
        receipt,
        notes,
      }),
      signal: AbortSignal.timeout(15000),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.id) {
      throw new ApiError(502, data?.error?.description || 'Failed to create Razorpay order');
    }

    return {
      ...data,
      providerMode: 'razorpay',
      keyId: cfg.keyId,
    };
  },

  verifyCheckoutSignature({ razorpayOrderId, razorpayPaymentId, razorpaySignature, providerMode }) {
    const cfg = getRazorpayRuntimeConfig();
    const secret = providerMode === 'dev_simulator' ? env.jwtSecret : cfg.keySecret;
    if (!secret || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return false;
    }
    const expected = signCheckoutHmac(razorpayOrderId, razorpayPaymentId, secret);
    return safeHexEqual(String(razorpaySignature), expected);
  },

  verifyWebhookSignature({ rawBody, signatureHeader }) {
    const cfg = getRazorpayRuntimeConfig();
    if (!cfg.webhookSecret || !Buffer.isBuffer(rawBody) || !signatureHeader) {
      return false;
    }
    const expected = signWebhookHmac(rawBody, cfg.webhookSecret);
    return safeHexEqual(String(signatureHeader), expected);
  },

  async fetchPayment(razorpayPaymentId, { providerMode, expectedOrder } = {}) {
    if (providerMode === 'dev_simulator') {
      if (env.isProduction) {
        throw new ApiError(500, 'Dev payment simulator is disabled in production');
      }
      return {
        id: razorpayPaymentId,
        order_id: expectedOrder.razorpayOrderId,
        amount: expectedOrder.totalPaise,
        currency: expectedOrder.currency,
        status: 'captured',
      };
    }

    const cfg = getRazorpayRuntimeConfig();
    const res = await fetch(`${cfg.apiBaseUrl}/payments/${encodeURIComponent(razorpayPaymentId)}`, {
      method: 'GET',
      headers: {
        Authorization: basicAuthHeader(cfg.keyId, cfg.keySecret),
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(15000),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.id) {
      throw new ApiError(502, data?.error?.description || 'Failed to verify payment with Razorpay');
    }
    return data;
  },

  async refundPayment(razorpayPaymentId, { amountPaise, notes = {}, providerMode } = {}) {
    if (providerMode === 'dev_simulator') {
      if (env.isProduction) {
        throw new ApiError(500, 'Dev payment simulator is disabled in production');
      }
      return {
        id: `rfnd_devsim_${crypto.randomBytes(8).toString('hex')}`,
        payment_id: razorpayPaymentId,
        amount: amountPaise,
        status: 'processed',
      };
    }

    const cfg = getRazorpayRuntimeConfig();
    const res = await fetch(
      `${cfg.apiBaseUrl}/payments/${encodeURIComponent(razorpayPaymentId)}/refund`,
      {
        method: 'POST',
        headers: {
          Authorization: basicAuthHeader(cfg.keyId, cfg.keySecret),
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ amount: amountPaise, notes }),
        signal: AbortSignal.timeout(15000),
      },
    );

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.id) {
      throw new ApiError(502, data?.error?.description || 'Razorpay refund request failed');
    }
    return data;
  },
};
