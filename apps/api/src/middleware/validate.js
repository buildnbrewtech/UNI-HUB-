import { ApiError } from '../utils/ApiError.js';

/**
 * Runs a validator from @uniihub/shared against req.body.
 * A validator returns an object of field errors ({} when valid).
 */
export const validate =
  (validator, options) =>
  (req, res, next) => {
    const errors = validator(req.body || {}, options);
    if (Object.keys(errors).length > 0) {
      return next(ApiError.badRequest('Validation failed', errors));
    }
    next();
  };
