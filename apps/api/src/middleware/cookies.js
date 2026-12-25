// Lightweight Cookie header parser so no extra library is needed.
export function parseCookieHeader(header = '') {
  const cookies = {};
  if (!header || typeof header !== 'string') return cookies;

  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const rawVal = part.slice(eqIdx + 1).trim();
    if (!key || cookies[key] !== undefined) continue;
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

export function cookieParser(req, res, next) {
  req.cookies = parseCookieHeader(req.headers.cookie);
  next();
}
