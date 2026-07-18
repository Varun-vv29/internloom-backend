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

module.exports = validate;
