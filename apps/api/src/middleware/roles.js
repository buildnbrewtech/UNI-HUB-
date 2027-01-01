import { ALL_ADMIN_ROLES, ROLES, hasAdminScope } from '@uniihub/shared';
import { ApiError } from '../utils/ApiError.js';

// Allows the request if the user has at least one of the given roles.
// Must be used after requireAuth.
export const requireRole =
  (...allowed) =>
  (req, res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    const expanded = allowed.includes(ROLES.ADMIN)
      ? [...new Set([...allowed, ...ALL_ADMIN_ROLES])]
      : allowed;
    const ok = req.user.roles.some((role) => expanded.includes(role));
    if (!ok) return next(ApiError.forbidden());
    next();
  };

// Enforces fine-grained admin scopes (super_admin, operations, finance, support, overview, audit).
export const requireAdminScope = (scope) => (req, res, next) => {
  if (!req.user) return next(ApiError.unauthorized());
  if (!hasAdminScope(req.user, scope)) {
    return next(ApiError.forbidden('Your admin role does not have permission for this section'));
  }
  next();
};
