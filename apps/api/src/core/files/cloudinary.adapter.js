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
  async upload({ buffer, mimeType, category, ext }) {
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
    const folder = `uniihub/${category}`;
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
    if (fileDoc.provider === 'cloudinary_staging') {
      if (env.isProduction) {
        throw new ApiError(500, 'Local disk media staging is disabled in production');
      }
      const fullPath = path.join(env.cloudinaryStagingDir, path.basename(fileDoc.storageKey));
      return fs.readFile(fullPath);
    }

    // Stream from Cloudinary authenticated URL using signed timestamp URL
    const { cloudName, apiKey, apiSecret } = env.cloudinary;
    const resourceType = fileDoc.mimeType === 'application/pdf' ? 'raw' : 'image';
    const expiresAt = Math.floor(Date.now() / 1000) + 120;
    const toSign = { expires_at: expiresAt, public_id: fileDoc.storageKey };
    const signature = signCloudinaryParams(toSign, apiSecret);
    const downloadUrl =
      `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/download` +
      `?public_id=${encodeURIComponent(fileDoc.storageKey)}` +
      `&type=authenticated&api_key=${encodeURIComponent(apiKey)}` +
      `&expires_at=${expiresAt}&signature=${signature}`;

    const res = await fetch(downloadUrl, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw ApiError.notFound('Media asset could not be retrieved');
    return Buffer.from(await res.arrayBuffer());
  },
};
