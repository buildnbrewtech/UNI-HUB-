import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';

export const smsService = {
  async sendOtp({ phone, otp, purpose, fetchImpl = fetch }) {
    if (env.smsWebhookUrl) {
      const res = await fetchImpl(env.smsWebhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(env.smsApiKey && { Authorization: `Bearer ${env.smsApiKey}` }),
        },
        body: JSON.stringify({ phone: `+91${phone}`, otp, purpose }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        throw new ApiError(502, 'Unable to deliver OTP SMS right now');
      }
      return { delivered: true, mode: 'sms_webhook' };
    }

    if (!env.isProduction) {
      console.log(`[sms:dev] OTP for +91${phone} (${purpose}): ${otp}`);
      return { delivered: true, mode: 'sms_dev' };
    }

    // SMS gateway is intentionally optional when Brevo email OTP is used.
    return { delivered: false, skipped: true, mode: 'sms_disabled' };
  },
};
