import { ApiError } from '../utils/ApiError.js';

// Allows the request if the user has at least one of the given roles.
// Must be used after requireAuth.
export const requireRole =
  (...allowed) =>
  (req, res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    const ok = req.user.roles.some((role) => allowed.includes(role));
    if (!ok) return next(ApiError.forbidden());
    next();
  };
