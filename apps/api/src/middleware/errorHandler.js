import { env } from '../config/env.js';

// Converts known library errors into clean API responses.
function normalize(err) {
  if (err.statusCode) return err;

  if (err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return { statusCode: 413, message: 'Uploaded file exceeds the maximum allowed size' };
    }
    return { statusCode: 400, message: err.message || 'Invalid file upload' };
  }
  if (err.name === 'ValidationError') {
    const details = Object.fromEntries(
      Object.entries(err.errors).map(([field, e]) => [field, e.message]),
    );
    return { statusCode: 400, message: 'Validation failed', details };
  }
  if (err.name === 'CastError') {
    return { statusCode: 400, message: `Invalid value for ${err.path}` };
  }
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return { statusCode: 409, message: `${field} already exists` };
  }
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    return { statusCode: 401, message: 'Invalid or expired token' };
  }
  if (err.type === 'entity.parse.failed') {
    return { statusCode: 400, message: 'Invalid JSON body' };
  }
  return { statusCode: 500, message: 'Something went wrong' };
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const { statusCode, message, details } = normalize(err);

  if (statusCode >= 500) console.error(err);

  res.status(statusCode).json({
    success: false,
    message,
    ...(details && { details }),
    ...(!env.isProduction && statusCode >= 500 && { stack: err.stack }),
  });
}
