import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load apps/api/.env first, then fall back to a root .env if present.
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';

function required(name, devFallback) {
  const value = process.env[name];
  if (value) return value;
  if (nodeEnv !== 'production' && devFallback !== undefined) {
    console.warn(`[env] ${name} is not set, using a development default.`);
    return devFallback;
  }
  throw new Error(`Missing required environment variable: ${name}`);
}

export const env = {
  nodeEnv,
  isProduction: nodeEnv === 'production',
  port: Number(process.env.PORT) || 5000,
  mongodbUri: required('MONGODB_URI', 'mongodb://127.0.0.1:27017/uniihub'),
  jwtSecret: required('JWT_SECRET', 'dev-only-insecure-secret'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};
