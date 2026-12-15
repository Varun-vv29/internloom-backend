const ApiError = require('../utils/ApiError');

/**
 * Joi Validation Middleware Factory.
 * Validates req.body, req.query, or req.params against a Joi schema.
 *
 * Usage: validate(schema, 'body') or validate(schema, 'query')
 */
const validate = (schema, property = 'body') => {
  return (req, res, next) => {
    const { error, value } = schema.validate(req[property], {
      abortEarly: false,       // Return all errors, not just the first
      stripUnknown: true,      // Remove unknown fields
      allowUnknown: false,
    });

    if (error) {
      const errors = error.details.map((detail) => ({
        field: detail.path.join('.'),
        message: detail.message.replace(/"/g, ''),
      }));

      return next(ApiError.badRequest('Validation failed', errors));
    }

    // Replace with validated (and stripped) value
    req[property] = value;
    next();
  };
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * router.param handler: rejects a malformed id with 400 before any lookup.
 * Usage: router.param('id', validateUuidParam)
 */
const validateUuidParam = (req, res, next, value, name) => {
  if (!UUID.test(value)) return next(ApiError.badRequest(`Invalid ${name}: expected a UUID`));
  return next();
};

module.exports = validate;
module.exports.validateUuidParam = validateUuidParam;
