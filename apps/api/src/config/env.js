import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../../../');

// Load apps/api/.env first, then fall back to a root .env if present.
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(repoRoot, '.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';

function isConfiguredValue(value) {
  const s = String(value || '').trim();
  return Boolean(s && !s.startsWith('ADD_') && s !== 'ADD_LATER');
}

function required(name, devFallback) {
  const value = process.env[name];
  if (isConfiguredValue(value)) return value;
  if (!isProduction && devFallback !== undefined) {
    console.warn(`[env] ${name} is not set, using a development default.`);
    return devFallback;
  }
  throw new Error(`Missing required environment variable: ${name}`);
}

export function buildStorageConfig(rawEnv = process.env) {
  const prod = (rawEnv.NODE_ENV || 'development') === 'production';

  const cloudinary = {
    cloudName: isConfiguredValue(rawEnv.CLOUDINARY_CLOUD_NAME) ? rawEnv.CLOUDINARY_CLOUD_NAME : '',
    apiKey: isConfiguredValue(rawEnv.CLOUDINARY_API_KEY) ? rawEnv.CLOUDINARY_API_KEY : '',
    apiSecret: isConfiguredValue(rawEnv.CLOUDINARY_API_SECRET) ? rawEnv.CLOUDINARY_API_SECRET : '',
  };
  cloudinary.enabled = Boolean(cloudinary.cloudName && cloudinary.apiKey && cloudinary.apiSecret);

  const s3AccessKey = rawEnv.PRIVATE_S3_ACCESS_KEY_ID || rawEnv.PRIVATE_S3_ACCESS_KEY || '';
  const s3SecretKey = rawEnv.PRIVATE_S3_SECRET_ACCESS_KEY || rawEnv.PRIVATE_S3_SECRET_KEY || '';

  const privateS3 = {
    endpoint: isConfiguredValue(rawEnv.PRIVATE_S3_ENDPOINT)
      ? rawEnv.PRIVATE_S3_ENDPOINT.replace(/\/+$/, '')
      : '',
    region: isConfiguredValue(rawEnv.PRIVATE_S3_REGION) ? rawEnv.PRIVATE_S3_REGION : '',
    bucket: isConfiguredValue(rawEnv.PRIVATE_S3_BUCKET) ? rawEnv.PRIVATE_S3_BUCKET : '',
    accessKeyId: isConfiguredValue(s3AccessKey) ? s3AccessKey : '',
    secretAccessKey: isConfiguredValue(s3SecretKey) ? s3SecretKey : '',
  };
  privateS3.enabled = Boolean(
    privateS3.endpoint &&
      privateS3.region &&
      privateS3.bucket &&
      privateS3.accessKeyId &&
      privateS3.secretAccessKey,
  );

  const privateStorageProvider = String(rawEnv.PRIVATE_STORAGE_PROVIDER || '').trim().toLowerCase();
  const useCloudinaryForPrivate = privateStorageProvider === 'cloudinary';

  if (prod) {
    const missing = [];
    if (!cloudinary.cloudName) missing.push('CLOUDINARY_CLOUD_NAME');
    if (!cloudinary.apiKey) missing.push('CLOUDINARY_API_KEY');
    if (!cloudinary.apiSecret) missing.push('CLOUDINARY_API_SECRET');

    const anyS3Set = Boolean(
      privateS3.endpoint ||
        privateS3.region ||
        privateS3.bucket ||
        privateS3.accessKeyId ||
        privateS3.secretAccessKey,
    );
    const requireS3 = !useCloudinaryForPrivate || anyS3Set;

    if (requireS3) {
      if (!privateS3.endpoint) missing.push('PRIVATE_S3_ENDPOINT');
      if (!privateS3.region) missing.push('PRIVATE_S3_REGION');
      if (!privateS3.bucket) missing.push('PRIVATE_S3_BUCKET');
      if (!privateS3.accessKeyId) missing.push('PRIVATE_S3_ACCESS_KEY_ID');
      if (!privateS3.secretAccessKey) missing.push('PRIVATE_S3_SECRET_ACCESS_KEY');
    }
    if (missing.length > 0) {
      throw new Error(
        `Production startup refused: durable storage is required (local disk is disabled in production). Missing: ${missing.join(', ')}`,
      );
    }
  }

  return { cloudinary, privateS3, useCloudinaryForPrivate };
}

const storageConfig = buildStorageConfig(process.env);

const rawGstRate = Number(process.env.GST_RATE_PERCENT ?? 0);
const gstRatePercent =
  Number.isFinite(rawGstRate) && rawGstRate >= 0 && rawGstRate <= 100 ? rawGstRate : 0;

const razorpayKeyId = isConfiguredValue(process.env.RAZORPAY_KEY_ID)
  ? process.env.RAZORPAY_KEY_ID
  : '';
const razorpayKeySecret = isConfiguredValue(process.env.RAZORPAY_KEY_SECRET)
  ? process.env.RAZORPAY_KEY_SECRET
  : '';
const razorpayWebhookSecret = isConfiguredValue(process.env.RAZORPAY_WEBHOOK_SECRET)
  ? process.env.RAZORPAY_WEBHOOK_SECRET
  : '';

if (isProduction && (!razorpayKeyId || !razorpayKeySecret)) {
  throw new Error(
    'Production startup refused: RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are required',
  );
}
if (isProduction && !razorpayWebhookSecret) {
  console.warn(
    '[env] RAZORPAY_WEBHOOK_SECRET is not set. Checkout signature verification remains active, but POST /api/v1/payments/webhook will reject all webhook requests until configured.',
  );
}

const normalizedClientOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

export const env = {
  nodeEnv,
  isProduction,
  port: Number(process.env.PORT) || 5000,
  mongodbUri:
    (isConfiguredValue(process.env.MONGODB_URI) && process.env.MONGODB_URI) ||
    (isConfiguredValue(process.env.MASTER_MONGODB_URI) && process.env.MASTER_MONGODB_URI) ||
    required('MONGODB_URI', 'mongodb://127.0.0.1:27017/uniihub'),
  jwtSecret: required('JWT_SECRET', 'dev-only-insecure-secret'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  sessionCookieName: process.env.SESSION_COOKIE_NAME || 'uniihub_session',
  csrfCookieName: process.env.CSRF_COOKIE_NAME || 'uniihub_csrf',
  cookieSameSite: isProduction ? 'none' : 'lax',
  cookieSecure: isProduction,
  sessionMaxAgeMs: Number(process.env.SESSION_MAX_AGE_MS) || 7 * 24 * 60 * 60 * 1000,
  clientOrigins: normalizedClientOrigins,
  otpTtlSeconds:
    Number(process.env.OTP_TTL_SECONDS) ||
    (Number(process.env.OTP_EXPIRY_MINUTES) ? Number(process.env.OTP_EXPIRY_MINUTES) * 60 : 300),
  otpMaxAttempts: Number(process.env.OTP_MAX_ATTEMPTS) || 5,
  otpResendCooldownSeconds: Number(process.env.OTP_RESEND_COOLDOWN_SECONDS) || 30,
  otpDevEcho: !isProduction && process.env.OTP_DEV_ECHO !== 'false',
  smsWebhookUrl: isConfiguredValue(process.env.SMS_WEBHOOK_URL) ? process.env.SMS_WEBHOOK_URL : '',
  smsApiKey: isConfiguredValue(process.env.SMS_API_KEY) ? process.env.SMS_API_KEY : '',
  brevo: {
    apiKey: process.env.BREVO_API_KEY || '',
    senderEmail: process.env.BREVO_SENDER_EMAIL || '',
    senderName: process.env.BREVO_SENDER_NAME || 'UniiHub',
    apiBaseUrl: (process.env.BREVO_API_BASE_URL || 'https://api.brevo.com/v3').replace(/\/+$/, ''),
  },
  appBaseUrl: (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',')[0].trim(),
  cloudinary: storageConfig.cloudinary,
  privateS3: storageConfig.privateS3,
  useCloudinaryForPrivate: storageConfig.useCloudinaryForPrivate,
  // Local disk directories are used ONLY when NODE_ENV !== 'production' and cloud credentials are unset
  privateStorageDir: path.resolve(
    process.env.PRIVATE_STORAGE_DIR || path.join(repoRoot, 'storage', 'private'),
  ),
  cloudinaryStagingDir: path.resolve(
    process.env.CLOUDINARY_STAGING_DIR || path.join(repoRoot, 'storage', 'cloudinary-staging'),
  ),
  privateLinkTtlSeconds: Number(process.env.PRIVATE_LINK_TTL_SECONDS) || 120,
  reconfirmIntervalDays: Number(process.env.RECONFIRM_INTERVAL_DAYS) || 15,
  plotHoldHours: Number(process.env.PLOT_HOLD_HOURS) || 24,
  crmFreeLimits: {
    maxMonthlyLeads: Number(process.env.CRM_FREE_MAX_MONTHLY_LEADS) || 25,
    maxCustomers: Number(process.env.CRM_FREE_MAX_CUSTOMERS) || 20,
    maxActiveReminders: Number(process.env.CRM_FREE_MAX_REMINDERS) || 15,
  },
  gstRatePercent,
  razorpay: {
    keyId: razorpayKeyId,
    keySecret: razorpayKeySecret,
    webhookSecret: razorpayWebhookSecret,
    apiBaseUrl: (process.env.RAZORPAY_API_BASE_URL || 'https://api.razorpay.com/v1').replace(
      /\/+$/,
      '',
    ),
    enabled: Boolean(razorpayKeyId && razorpayKeySecret),
    devSimulator: !isProduction && !(razorpayKeyId && razorpayKeySecret),
  },
};
