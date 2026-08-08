const config = require('../config');

/**
 * Global error handler middleware.
 * Must be registered as the LAST middleware in Express.
 */
function errorHandler(err, req, res, _next) {
  // Default to 500
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';
  let detail = undefined;

  // Handle specific error types
  if (err.code === '23505') {
    // PostgreSQL unique violation
    statusCode = 409;
    message = 'A record with this value already exists';
    detail = err.detail;
  } else if (err.code === '23503') {
    // PostgreSQL foreign key violation
    statusCode = 400;
    message = 'Referenced record does not exist';
  } else if (err.type === 'entity.too.large') {
    statusCode = 413;
    message = 'Request body too large';
  } else if (err.name === 'MulterError') {
    statusCode = 400;
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = `File too large. Maximum size is ${config.maxFileSizeMB}MB`;
    } else if (err.code === 'LIMIT_FILE_COUNT') {
      message = `Too many files. Maximum is ${config.maxFilesPerUpload} per upload`;
    } else {
      message = err.message;
    }
  }

  // Log server errors
  if (statusCode >= 500) {
    console.error('Server error:', {
      method: req.method,
      path: req.path,
      error: err.message,
      stack: config.nodeEnv === 'development' ? err.stack : undefined,
    });
  }

  res.status(statusCode).json({
    success: false,
    error: message,
    ...(detail && config.nodeEnv === 'development' ? { detail } : {}),
  });
}

module.exports = { errorHandler };
