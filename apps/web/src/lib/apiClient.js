const BASE_URL = (import.meta.env.VITE_API_URL || '/api/v1').trim().replace(/\/+$/, '');
const CSRF_COOKIE = 'uniihub_csrf';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const PRE_AUTH_POST_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/password/reset',
  '/auth/otp/send',
]);

try {
  localStorage.removeItem('uniihub_token');
} catch {
  // ignore private-mode storage errors
}

let cachedCsrfToken = '';
let csrfInflight = null;

/**
 * Resolves a backend-relative URL (such as /api/v1/files/media/...) to the configured API origin
 * so images, brochures, and private signed downloads work when frontend & backend are on separate domains.
 */
export function resolveApiUrl(rawUrl) {
  if (!rawUrl) return '';
  if (/^https?:\/\//i.test(rawUrl) || rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) {
    return rawUrl;
  }
  // Keep frontend static assets (e.g. /images/hero.jpg) on the frontend origin.
  if (!rawUrl.startsWith('/api/')) return rawUrl;
  if (/^https?:\/\//i.test(BASE_URL)) {
    const apiOrigin = new URL(BASE_URL).origin;
    return `${apiOrigin}${rawUrl}`;
  }
  return rawUrl;
}

/**
 * Opens an authenticated private document via fetch + Blob URL so cookies and headers work
 * reliably across separate frontend/backend domains without popup-blocker or blank-tab failures.
 */
export async function openPrivateFileUrl(rawUrl) {
  const fullUrl = resolveApiUrl(rawUrl);
  if (!fullUrl) return;
  // NOTE: Do NOT pass 'noopener' in windowFeatures here — per HTML5 spec, 'noopener' forces
  // window.open() to return null while opening an orphan about:blank tab. Instead, clear
  // popup.opener manually so we keep the WindowProxy handle to load the fetched Blob URL.
  const popup = typeof window !== 'undefined' ? window.open('', '_blank') : null;
  if (popup) {
    try {
      popup.opener = null;
    } catch {
      // ignore cross-context opener assignment errors
    }
  }
  try {
    const res = await fetch(fullUrl, {
      method: 'GET',
      credentials: 'include',
    });
    if (!res.ok) {
      const payload = await res.json().catch(() => null);
      if (popup && !popup.closed) popup.close();
      throw new ApiRequestError(
        res.status,
        payload?.message || `Could not open document (${res.status})`,
      );
    }
    const rawBlob = await res.blob();
    const contentType = res.headers.get('content-type') || rawBlob.type || 'application/octet-stream';
    const blob = rawBlob.type ? rawBlob : new Blob([rawBlob], { type: contentType });
    const objectUrl = URL.createObjectURL(blob);
    if (popup && !popup.closed) {
      popup.location.replace(objectUrl);
    } else if (typeof document !== 'undefined') {
      const link = document.createElement('a');
      link.href = objectUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
    setTimeout(() => URL.revokeObjectURL(objectUrl), 120_000);
  } catch (err) {
    if (popup && !popup.closed) popup.close();
    throw err;
  }
}

export function clearCsrfToken() {
  cachedCsrfToken = '';
}

function readCookie(name) {
  if (typeof document === 'undefined') return '';
  const match = document.cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : '';
}

async function fetchFreshCsrfToken() {
  if (csrfInflight) return csrfInflight;
  csrfInflight = (async () => {
    try {
      const res = await fetch(new URL(`${BASE_URL}/auth/csrf`, window.location.origin), {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      const payload = await res.json().catch(() => null);
      cachedCsrfToken = payload?.data?.csrfToken || readCookie(CSRF_COOKIE) || '';
      return cachedCsrfToken;
    } finally {
      csrfInflight = null;
    }
  })();
  return csrfInflight;
}

async function ensureCsrfToken() {
  const fromCookie = readCookie(CSRF_COOKIE);
  if (fromCookie) {
    cachedCsrfToken = fromCookie;
    return fromCookie;
  }
  if (cachedCsrfToken) return cachedCsrfToken;
  return fetchFreshCsrfToken();
}

export class ApiRequestError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/**
 * Fetch wrapper using httpOnly cross-site-ready session cookies + double-submit CSRF token.
 * Supports both JSON payloads and multipart FormData uploads.
 */
async function request(path, { method = 'GET', body, query, _csrfRetried = false } = {}) {
  const url = new URL(BASE_URL + path, window.location.origin);
  if (query) {
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
    });
  }

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const headers = { Accept: 'application/json' };
  if (body !== undefined && !isFormData) headers['Content-Type'] = 'application/json';
  if (!SAFE_METHODS.has(method)) {
    const isCrossOrigin = typeof document !== 'undefined' && !readCookie(CSRF_COOKIE);
    const csrf =
      isCrossOrigin && PRE_AUTH_POST_PATHS.has(path)
        ? await fetchFreshCsrfToken()
        : await ensureCsrfToken();
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }

  let response;
  try {
    response = await fetch(url, {
      method,
      credentials: 'include',
      headers,
      body:
        body === undefined
          ? undefined
          : isFormData
            ? body
            : JSON.stringify(body),
    });
  } catch {
    throw new ApiRequestError(0, 'Cannot reach the server. Is the API running?');
  }

  const payload = await response.json().catch(() => null);
  if (payload?.data?.csrfToken) {
    cachedCsrfToken = payload.data.csrfToken;
  } else {
    const latestCookie = readCookie(CSRF_COOKIE);
    if (latestCookie) cachedCsrfToken = latestCookie;
  }

  // If the CSRF cookie rotated/expired (e.g. after server restart), fetch once and retry cleanly.
  if (
    response.status === 403 &&
    !SAFE_METHODS.has(method) &&
    !_csrfRetried &&
    /csrf/i.test(payload?.message || '')
  ) {
    cachedCsrfToken = '';
    await fetchFreshCsrfToken();
    return request(path, { method, body, query, _csrfRetried: true });
  }

  if (!response.ok || !payload?.success) {
    throw new ApiRequestError(
      response.status,
      payload?.message || `Request failed (${response.status})`,
      payload?.details,
    );
  }
  return payload.data;
}

export const api = {
  get: (path, query) => request(path, { query }),
  post: (path, body) => request(path, { method: 'POST', body }),
  patch: (path, body) => request(path, { method: 'PATCH', body }),
  delete: (path) => request(path, { method: 'DELETE' }),
  upload: (path, formData) => request(path, { method: 'POST', body: formData }),
};
