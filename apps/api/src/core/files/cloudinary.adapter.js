import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';

function signCloudinaryParams(params, apiSecret) {
  const serialized = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');
  return crypto.createHash('sha1').update(`${serialized}${apiSecret}`).digest('hex');
}

/**
 * Uploads photos & brochures to Cloudinary using authenticated delivery
 * so raw Cloudinary URLs are not publicly accessible before admin approval.
 * Falls back to non-public local staging directory in dev/test when Cloudinary keys are unset.
 */
export const cloudinaryAdapter = {
  async upload({ buffer, mimeType, category, ext, visibility = 'moderated_public' }) {
    if (!env.cloudinary.enabled) {
      if (env.isProduction) {
        throw new ApiError(500, 'Cloudinary credentials are required in production');
      }
      await fs.mkdir(env.cloudinaryStagingDir, { recursive: true });
      const key = `${category}-${crypto.randomUUID()}${ext}`;
      await fs.writeFile(path.join(env.cloudinaryStagingDir, key), buffer);
      return {
        provider: 'cloudinary_staging',
        storageKey: key,
        remoteUrl: '',
      };
    }

    const { cloudName, apiKey, apiSecret } = env.cloudinary;
    const resourceType = mimeType === 'application/pdf' ? 'raw' : 'image';
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = visibility === 'private' ? `uniihub/private/${category}` : `uniihub/${category}`;
    const paramsToSign = { folder, timestamp, type: 'authenticated' };
    const signature = signCloudinaryParams(paramsToSign, apiSecret);

    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mimeType }), `upload${ext}`);
    form.append('api_key', apiKey);
    form.append('timestamp', String(timestamp));
    form.append('folder', folder);
    form.append('type', 'authenticated');
    form.append('signature', signature);

    const endpoint = `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`;
    const res = await fetch(endpoint, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(20000),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.public_id) {
      throw new ApiError(502, data?.error?.message || 'Cloudinary upload failed');
    }

    return {
      provider: 'cloudinary',
      storageKey: data.public_id,
      remoteUrl: data.secure_url,
    };
  },

  async readBuffer(fileDoc) {
    if (fileDoc.provider === 'cloudinary_staging' || fileDoc.provider === 'local_staging') {
      if (env.isProduction) {
        throw new ApiError(500, 'Local disk media staging is disabled in production');
      }
      const fullPath = path.join(env.cloudinaryStagingDir, path.basename(fileDoc.storageKey));
      try {
        return await fs.readFile(fullPath);
      } catch {
        throw ApiError.notFound('Media file not found in local staging storage');
      }
    }

    if (!env.cloudinary.enabled) {
      throw ApiError.notFound('Media asset could not be retrieved (Cloudinary is not configured)');
    }

    // Stream from Cloudinary authenticated download endpoint using signed timestamp
    const { cloudName, apiKey, apiSecret } = env.cloudinary;
    const isPdf = fileDoc.mimeType === 'application/pdf';
    const resourceType = isPdf ? 'raw' : 'image';
    const extMap = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'application/pdf': 'pdf',
    };
    const format = extMap[fileDoc.mimeType] || '';
    const timestamp = Math.floor(Date.now() / 1000);

    const buildDownloadUrl = (extra = {}) => {
      const toSign = { public_id: fileDoc.storageKey, timestamp, type: 'authenticated', ...extra };
      const signature = signCloudinaryParams(toSign, apiSecret);
      const params = new URLSearchParams({
        ...toSign,
        api_key: apiKey,
        timestamp: String(timestamp),
        signature,
      });
      return `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/download?${params.toString()}`;
    };

    const tryDownload = async (url) => {
      if (!url) return null;
      const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (r.ok) return Buffer.from(await r.arrayBuffer());
      return null;
    };

    // 1. Try signed Cloudinary private download with explicit format when available.
    const primaryBuf = await tryDownload(buildDownloadUrl(format && !isPdf ? { format } : {}));
    if (primaryBuf) return primaryBuf;

    // 2. Retry without format parameter (for assets stored with format in public_id).
    const secondaryBuf = await tryDownload(buildDownloadUrl());
    if (secondaryBuf) return secondaryBuf;

    // 3. Fallback to signed delivery URL if remoteUrl was stored.
    if (fileDoc.remoteUrl) {
      const directBuf = await tryDownload(fileDoc.remoteUrl);
      if (directBuf) return directBuf;
    }

    throw ApiError.notFound('Media asset could not be retrieved from Cloudinary');
  },

  buildOptimizedUrl(fileDoc, { width = 1200, quality = 'auto', format = 'auto' } = {}) {
    if (!fileDoc || fileDoc.provider !== 'cloudinary' || !env.cloudinary.cloudName) {
      return '';
    }
    const resourceType = fileDoc.mimeType === 'application/pdf' ? 'raw' : 'image';
    if (resourceType === 'raw') {
      return `https://res.cloudinary.com/${env.cloudinary.cloudName}/raw/authenticated/${fileDoc.storageKey}`;
    }
    return `https://res.cloudinary.com/${env.cloudinary.cloudName}/image/authenticated/f_${format},q_${quality},w_${width},c_limit/${fileDoc.storageKey}`;
  },

  async deleteAsset(fileDoc, { fetchImpl = fetch } = {}) {
    if (!fileDoc) return { deleted: false };
    if (fileDoc.provider === 'cloudinary_staging' || fileDoc.provider === 'local_staging') {
      const fullPath = path.join(env.cloudinaryStagingDir, path.basename(fileDoc.storageKey));
      await fs.unlink(fullPath).catch(() => {});
      return { deleted: true, provider: fileDoc.provider };
    }
    if (!env.cloudinary.enabled) {
      return { deleted: false, reason: 'cloudinary_not_configured' };
    }
    const { cloudName, apiKey, apiSecret } = env.cloudinary;
    const resourceType = fileDoc.mimeType === 'application/pdf' ? 'raw' : 'image';
    const timestamp = Math.floor(Date.now() / 1000);
    const paramsToSign = { public_id: fileDoc.storageKey, timestamp, type: 'authenticated' };
    const signature = signCloudinaryParams(paramsToSign, apiSecret);

    const form = new FormData();
    form.append('public_id', fileDoc.storageKey);
    form.append('type', 'authenticated');
    form.append('api_key', apiKey);
    form.append('timestamp', String(timestamp));
    form.append('signature', signature);

    const endpoint = `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/destroy`;
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => null);
    return { deleted: Boolean(res.ok && data?.result === 'ok'), provider: 'cloudinary', result: data?.result || null };
  },
};
