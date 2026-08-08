/**
 * Lightweight request validation helpers.
 * Returns middleware functions that validate and reject bad requests early.
 */

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Middleware that checks required body fields are present and non-empty.
 * @param {string[]} fields - Array of required field names
 */
function validateRequired(fields) {
  return (req, res, next) => {
    const missing = [];
    for (const field of fields) {
      if (req.body[field] === undefined || req.body[field] === null || req.body[field] === '') {
        missing.push(field);
      }
    }
    if (missing.length > 0) {
      return res.status(400).json({
        success: false,
        error: `Missing required fields: ${missing.join(', ')}`,
      });
    }
    next();
  };
}

/**
 * Validate that a string is a valid email format.
 */
function isValidEmail(email) {
  return typeof email === 'string' && EMAIL_REGEX.test(email);
}

/**
 * Validate that a string is a valid UUID v4.
 */
function isValidUUID(id) {
  return typeof id === 'string' && UUID_REGEX.test(id);
}

/**
 * Middleware that validates UUID route params.
 * @param  {...string} paramNames - Names of route params to validate
 */
function validateUUIDParams(...paramNames) {
  return (req, res, next) => {
    for (const param of paramNames) {
      if (req.params[param] && !isValidUUID(req.params[param])) {
        return res.status(400).json({
          success: false,
          error: `Invalid ${param} format`,
        });
      }
    }
    next();
  };
}

module.exports = { validateRequired, isValidEmail, isValidUUID, validateUUIDParams };
