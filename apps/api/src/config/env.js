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

function required(name, devFallback) {
  const value = process.env[name];
  if (value) return value;
  if (!isProduction && devFallback !== undefined) {
    console.warn(`[env] ${name} is not set, using a development default.`);
    return devFallback;
  }
  throw new Error(`Missing required environment variable: ${name}`);
}

export function buildStorageConfig(rawEnv = process.env) {
  const prod = (rawEnv.NODE_ENV || 'development') === 'production';

  const cloudinary = {
    cloudName: rawEnv.CLOUDINARY_CLOUD_NAME || '',
    apiKey: rawEnv.CLOUDINARY_API_KEY || '',
    apiSecret: rawEnv.CLOUDINARY_API_SECRET || '',
  };
  cloudinary.enabled = Boolean(cloudinary.cloudName && cloudinary.apiKey && cloudinary.apiSecret);

  const privateS3 = {
    endpoint: (rawEnv.PRIVATE_S3_ENDPOINT || '').replace(/\/+$/, ''),
    region: rawEnv.PRIVATE_S3_REGION || '',
    bucket: rawEnv.PRIVATE_S3_BUCKET || '',
    accessKeyId: rawEnv.PRIVATE_S3_ACCESS_KEY_ID || '',
    secretAccessKey: rawEnv.PRIVATE_S3_SECRET_ACCESS_KEY || '',
  };
  privateS3.enabled = Boolean(
    privateS3.endpoint &&
      privateS3.region &&
      privateS3.bucket &&
      privateS3.accessKeyId &&
      privateS3.secretAccessKey,
  );

  if (prod) {
    const missing = [];
    if (!cloudinary.cloudName) missing.push('CLOUDINARY_CLOUD_NAME');
    if (!cloudinary.apiKey) missing.push('CLOUDINARY_API_KEY');
    if (!cloudinary.apiSecret) missing.push('CLOUDINARY_API_SECRET');
    if (!privateS3.endpoint) missing.push('PRIVATE_S3_ENDPOINT');
    if (!privateS3.region) missing.push('PRIVATE_S3_REGION');
    if (!privateS3.bucket) missing.push('PRIVATE_S3_BUCKET');
    if (!privateS3.accessKeyId) missing.push('PRIVATE_S3_ACCESS_KEY_ID');
    if (!privateS3.secretAccessKey) missing.push('PRIVATE_S3_SECRET_ACCESS_KEY');
    if (missing.length > 0) {
      throw new Error(
        `Production startup refused: durable storage is required (local disk is disabled in production). Missing: ${missing.join(', ')}`,
      );
    }
  }

  return { cloudinary, privateS3 };
}

const storageConfig = buildStorageConfig(process.env);

const rawGstRate = Number(process.env.GST_RATE_PERCENT ?? 0);
const gstRatePercent =
  Number.isFinite(rawGstRate) && rawGstRate >= 0 && rawGstRate <= 100 ? rawGstRate : 0;

const razorpayKeyId = process.env.RAZORPAY_KEY_ID || '';
const razorpayKeySecret = process.env.RAZORPAY_KEY_SECRET || '';
const razorpayWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || '';

if (isProduction && (!razorpayKeyId || !razorpayKeySecret || !razorpayWebhookSecret)) {
  throw new Error(
    'Production startup refused: RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET are required',
  );
}

export const env = {
  nodeEnv,
  isProduction,
  port: Number(process.env.PORT) || 5000,
  mongodbUri: required('MONGODB_URI', 'mongodb://127.0.0.1:27017/uniihub'),
  jwtSecret: required('JWT_SECRET', 'dev-only-insecure-secret'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  sessionCookieName: process.env.SESSION_COOKIE_NAME || 'uniihub_session',
  csrfCookieName: process.env.CSRF_COOKIE_NAME || 'uniihub_csrf',
  sessionMaxAgeMs: Number(process.env.SESSION_MAX_AGE_MS) || 7 * 24 * 60 * 60 * 1000,
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  otpTtlSeconds: Number(process.env.OTP_TTL_SECONDS) || 300,
  otpMaxAttempts: Number(process.env.OTP_MAX_ATTEMPTS) || 5,
  otpResendCooldownSeconds: Number(process.env.OTP_RESEND_COOLDOWN_SECONDS) || 30,
  otpDevEcho: !isProduction && process.env.OTP_DEV_ECHO !== 'false',
  smsWebhookUrl: process.env.SMS_WEBHOOK_URL || '',
  smsApiKey: process.env.SMS_API_KEY || '',
  cloudinary: storageConfig.cloudinary,
  privateS3: storageConfig.privateS3,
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
