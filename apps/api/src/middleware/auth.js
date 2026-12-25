import { env } from '../config/env.js';
import { verifyToken } from '../core/auth/token.js';
import { usersService } from '../core/users/user.service.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function readSessionToken(req) {
  const cookieToken = req.cookies?.[env.sessionCookieName];
  if (cookieToken) return cookieToken;

  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  return scheme === 'Bearer' && token ? token : null;
}

async function loadUser(token) {
  const payload = verifyToken(token);
  const user = await usersService.findById(payload.sub);
  if (!user) throw ApiError.unauthorized('Account not found');
  if (!user.isActive || user.isBlocked) {
    throw ApiError.forbidden(user.blockedReason || 'Account is blocked or disabled');
  }
  return user;
}

// Requires a valid session cookie (or bearer token). Sets req.user.
export const requireAuth = asyncHandler(async (req, res, next) => {
  const token = readSessionToken(req);
  if (!token) throw ApiError.unauthorized();
  req.user = await loadUser(token);
  next();
});

// Sets req.user when a valid session exists, without blocking anonymous visitors.
export const optionalAuth = asyncHandler(async (req, res, next) => {
  const token = readSessionToken(req);
  if (token) {
    try {
      req.user = await loadUser(token);
    } catch {
      req.user = undefined;
    }
  }
  next();
});
