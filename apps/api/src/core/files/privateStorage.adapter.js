import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmac(key, data) {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function deriveSigningKey(secretAccessKey, dateStamp, region, service = 's3') {
  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, 'aws4_request');
}

function encodeS3Path(segment) {
  return encodeURIComponent(segment).replace(/%2F/g, '/');
}

/**
 * Builds signed AWS Signature Version 4 headers for path-style S3-compatible requests
 * (AWS S3, Cloudflare R2, Backblaze B2, MinIO, DigitalOcean Spaces) with zero SDK dependency.
 */
export function buildSigV4Request({
  method,
  s3Config,
  objectKey,
  body = Buffer.alloc(0),
  contentType = '',
  now = new Date(),
}) {
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body);

  const baseUrl = new URL(s3Config.endpoint);
  const basePath = baseUrl.pathname.replace(/\/+$/, '');
  const canonicalUri = `${basePath}/${encodeS3Path(s3Config.bucket)}/${encodeS3Path(objectKey)}`;
  const fullUrl = `${baseUrl.origin}${canonicalUri}`;

  const headersToSign = {
    host: baseUrl.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    ...(contentType ? { 'content-type': contentType } : {}),
  };

  const sortedHeaderNames = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderNames
    .map((k) => `${k}:${String(headersToSign[k]).trim()}\n`)
    .join('');
  const signedHeaders = sortedHeaderNames.join(';');

  const canonicalRequest = [
    method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${s3Config.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = deriveSigningKey(s3Config.secretAccessKey, dateStamp, s3Config.region, 's3');
  const signature = crypto
    .createHmac('sha256', signingKey)
    .update(stringToSign, 'utf8')
    .digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${s3Config.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return {
    url: fullUrl,
    headers: {
      Authorization: authorization,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      ...(contentType ? { 'Content-Type': contentType } : {}),
    },
  };
}

/**
 * Private document storage adapter for identity KYC and property ownership documents.
 * - Production: private S3-compatible bucket ONLY (survives redeploy, private ACL, never public URLs).
 * - Dev/Test: uses private S3 when configured, or falls back to non-public local disk.
 */
export const privateStorageAdapter = {
  async upload({ buffer, mimeType, category, ext, s3Override = null }) {
    const s3 = s3Override || env.privateS3;

    if (!s3.enabled) {
      if (env.isProduction) {
        throw new ApiError(500, 'Private S3 object storage is required in production');
      }
      await fs.mkdir(env.privateStorageDir, { recursive: true });
      const localKey = `${category}-${crypto.randomUUID()}${ext}`;
      await fs.writeFile(path.join(env.privateStorageDir, localKey), buffer);
      return {
        provider: 'private_local',
        storageKey: localKey,
      };
    }

    const objectKey = `private/${category}/${crypto.randomUUID()}${ext}`;
    const signed = buildSigV4Request({
      method: 'PUT',
      s3Config: s3,
      objectKey,
      body: buffer,
      contentType: mimeType,
    });

    const res = await fetch(signed.url, {
      method: 'PUT',
      headers: signed.headers,
      body: buffer,
      signal: AbortSignal.timeout(20000),
    });

    if (!res.ok) {
      throw new ApiError(502, `Private S3 upload failed (${res.status})`);
    }

    return {
      provider: 'private_s3',
      storageKey: objectKey,
    };
  },

  async readBuffer(fileDoc, s3Override = null) {
    if (fileDoc.provider === 'private_local') {
      if (env.isProduction) {
        throw new ApiError(500, 'Local disk private files are disabled in production');
      }
      const fullPath = path.join(env.privateStorageDir, path.basename(fileDoc.storageKey));
      return fs.readFile(fullPath).catch(() => {
        throw ApiError.notFound('Private document file is missing');
      });
    }

    const s3 = s3Override || env.privateS3;
    if (!s3.enabled) {
      throw new ApiError(500, 'Private S3 storage is not configured');
    }

    const signed = buildSigV4Request({
      method: 'GET',
      s3Config: s3,
      objectKey: fileDoc.storageKey,
    });

    const res = await fetch(signed.url, {
      method: 'GET',
      headers: signed.headers,
      signal: AbortSignal.timeout(20000),
    });

    if (res.status === 404) throw ApiError.notFound('Private document not found in storage');
    if (!res.ok) throw new ApiError(502, `Private S3 download failed (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  },
};
