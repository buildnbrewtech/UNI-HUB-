import path from 'node:path';
import { FILE_CATEGORIES } from '@uniihub/shared';
import { ApiError } from '../../utils/ApiError.js';

const MB = 1024 * 1024;

export const MAX_UPLOAD_BYTES = 10 * MB;

const FORMAT_RULES = {
  'image/jpeg': { extensions: ['.jpg', '.jpeg'] },
  'image/png': { extensions: ['.png'] },
  'image/webp': { extensions: ['.webp'] },
  'application/pdf': { extensions: ['.pdf'] },
};

export const CATEGORY_POLICY = Object.freeze({
  [FILE_CATEGORIES.PHOTO]: {
    visibility: 'moderated_public',
    maxBytes: 5 * MB,
    allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
  },
  [FILE_CATEGORIES.BROCHURE]: {
    visibility: 'moderated_public',
    maxBytes: 10 * MB,
    allowedMimes: ['application/pdf'],
  },
  [FILE_CATEGORIES.IDENTITY_DOC]: {
    visibility: 'private',
    maxBytes: 10 * MB,
    allowedMimes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
  },
  [FILE_CATEGORIES.OWNERSHIP_DOC]: {
    visibility: 'private',
    maxBytes: 10 * MB,
    allowedMimes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
  },
});

/**
 * Inspects actual file header magic bytes rather than trusting extension or Content-Type.
 */
export function detectMimeFromBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  // PDF: "%PDF-"
  if (buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }

  return null;
}

export function validateUploadedFile(file, category) {
  const policy = CATEGORY_POLICY[category];
  if (!policy) {
    throw ApiError.badRequest(`Invalid file category: ${category}`);
  }
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw ApiError.badRequest('No file content uploaded');
  }
  if (file.buffer.length > policy.maxBytes) {
    throw new ApiError(
      413,
      `File exceeds maximum size of ${Math.round(policy.maxBytes / MB)} MB for ${category}`,
    );
  }

  const detectedMime = detectMimeFromBuffer(file.buffer);
  if (!detectedMime || !policy.allowedMimes.includes(detectedMime)) {
    throw ApiError.badRequest(
      `Unsupported or invalid file content for ${category}. Allowed: ${policy.allowedMimes.join(', ')}`,
    );
  }

  const ext = path.extname(String(file.originalname || '')).toLowerCase();
  const allowedExts = FORMAT_RULES[detectedMime]?.extensions || [];
  if (!ext || !allowedExts.includes(ext)) {
    throw ApiError.badRequest(
      `File extension (${ext || 'none'}) does not match actual file content (${detectedMime})`,
    );
  }

  const declared = String(file.mimetype || '').toLowerCase();
  if (declared && declared !== 'application/octet-stream' && declared !== detectedMime) {
    throw ApiError.badRequest(
      `Declared MIME type (${declared}) does not match actual file content (${detectedMime})`,
    );
  }

  return { detectedMime, ext, policy };
}
