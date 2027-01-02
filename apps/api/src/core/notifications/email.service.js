import { isValidEmail } from '@uniihub/shared';
import { env } from '../../config/env.js';
import { renderEmailTemplate } from './email.templates.js';

const PLACEHOLDER_TOKENS = new Set([
  'ADD_BREVO_API_KEY',
  'ADD_BREVO_KEY_LATER',
  'ADD_VERIFIED_SENDER_EMAIL',
]);

const DEFAULT_DEDUPE_TTL_MS = 5 * 60 * 1000;
const recentDeliveries = new Map();
const devCapturedEmails = [];

function isConfiguredValue(val) {
  const s = String(val || '').trim();
  return Boolean(s && !PLACEHOLDER_TOKENS.has(s) && !s.startsWith('ADD_'));
}

export function getBrevoRuntimeConfig() {
  const apiKey = process.env.BREVO_API_KEY ?? env.brevo.apiKey;
  const senderEmail = process.env.BREVO_SENDER_EMAIL ?? env.brevo.senderEmail;
  const senderName = process.env.BREVO_SENDER_NAME || env.brevo.senderName || 'UniiHub';
  const apiBaseUrl = (process.env.BREVO_API_BASE_URL || env.brevo.apiBaseUrl).replace(/\/+$/, '');
  const enabled =
    isConfiguredValue(apiKey) && isConfiguredValue(senderEmail) && isValidEmail(senderEmail);

  return { apiKey, senderEmail, senderName, apiBaseUrl, enabled };
}

function pruneDedupe(now) {
  for (const [key, expiresAt] of recentDeliveries.entries()) {
    if (expiresAt <= now) recentDeliveries.delete(key);
  }
}

export const emailService = {
  clearDedupeCacheForTests() {
    recentDeliveries.clear();
  },

  getSentTestEmails() {
    return env.isProduction ? [] : [...devCapturedEmails];
  },

  clearSentTestEmails() {
    devCapturedEmails.length = 0;
  },

  async sendTemplateEmail({
    toEmail,
    toName = '',
    template,
    variables = {},
    dedupeKey = '',
    dedupeTtlMs = DEFAULT_DEDUPE_TTL_MS,
    tags = ['transactional'],
    fetchImpl = fetch,
  }) {
    const cleanEmail = String(toEmail || '').trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      return { delivered: false, skipped: true, reason: 'invalid_recipient' };
    }

    const now = Date.now();
    pruneDedupe(now);
    if (dedupeKey) {
      const existingExpiry = recentDeliveries.get(dedupeKey);
      if (existingExpiry && existingExpiry > now) {
        return { delivered: false, skipped: true, duplicatePrevented: true, dedupeKey };
      }
    }

    const { subject, html } = renderEmailTemplate(template, variables);
    const cfg = getBrevoRuntimeConfig();

    if (!cfg.enabled) {
      if (!env.isProduction) {
        if (dedupeKey) recentDeliveries.set(dedupeKey, now + dedupeTtlMs);
        devCapturedEmails.push({
          toEmail: cleanEmail,
          toName: String(toName || '').trim(),
          template,
          subject,
          html,
          dedupeKey,
          sentAt: new Date(now).toISOString(),
          mode: 'mock_dev',
        });
        // Never log OTP codes or secrets.
        console.log(`[email:dev] Mocked ${template} email -> ${cleanEmail} (${subject})`);
        return { delivered: true, mode: 'mock_dev', template, subject };
      }

      console.warn(`[email] Brevo credentials not configured; skipped ${template} -> ${cleanEmail}`);
      return { delivered: false, skipped: true, reason: 'brevo_not_configured' };
    }

    try {
      const res = await fetchImpl(`${cfg.apiBaseUrl}/smtp/email`, {
        method: 'POST',
        headers: {
          'api-key': cfg.apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: cfg.senderName, email: cfg.senderEmail },
          to: [{ email: cleanEmail, ...(toName && { name: String(toName).trim() }) }],
          subject,
          htmlContent: html,
          tags,
        }),
        signal: AbortSignal.timeout(8000),
      });

      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        const errCode = payload?.code ? ` code=${payload.code}` : '';
        console.error(
          `[email:brevo] Delivery failed (${res.status}${errCode}) for ${template} -> ${cleanEmail}`,
        );
        return { delivered: false, mode: 'brevo', status: res.status, code: payload?.code || null };
      }

      if (dedupeKey) recentDeliveries.set(dedupeKey, now + dedupeTtlMs);
      console.log(
        `[email:brevo] Sent ${template} -> ${cleanEmail} (messageId=${payload?.messageId || 'ok'})`,
      );
      return {
        delivered: true,
        mode: 'brevo',
        messageId: payload?.messageId || null,
        template,
      };
    } catch (err) {
      console.error(`[email:brevo] Error sending ${template} -> ${cleanEmail}: ${err.message}`);
      return { delivered: false, mode: 'brevo', reason: 'network_error' };
    }
  },

  async sendTemplateEmailSafe(options) {
    try {
      return await this.sendTemplateEmail(options);
    } catch (err) {
      console.error(`[email] Unexpected email error (${options?.template}): ${err.message}`);
      return { delivered: false, reason: 'unexpected_error' };
    }
  },
};
