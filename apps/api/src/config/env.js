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

const cloudinaryCloudName = process.env.CLOUDINARY_CLOUD_NAME || '';
const cloudinaryApiKey = process.env.CLOUDINARY_API_KEY || '';
const cloudinaryApiSecret = process.env.CLOUDINARY_API_SECRET || '';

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
  cloudinary: {
    cloudName: cloudinaryCloudName,
    apiKey: cloudinaryApiKey,
    apiSecret: cloudinaryApiSecret,
    enabled: Boolean(cloudinaryCloudName && cloudinaryApiKey && cloudinaryApiSecret),
  },
  privateStorageDir: path.resolve(
    process.env.PRIVATE_STORAGE_DIR || path.join(repoRoot, 'storage', 'private'),
  ),
  cloudinaryStagingDir: path.resolve(
    process.env.CLOUDINARY_STAGING_DIR || path.join(repoRoot, 'storage', 'cloudinary-staging'),
  ),
  privateLinkTtlSeconds: Number(process.env.PRIVATE_LINK_TTL_SECONDS) || 120,
  reconfirmIntervalDays: Number(process.env.RECONFIRM_INTERVAL_DAYS) || 15,
};
