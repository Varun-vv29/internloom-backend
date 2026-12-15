const Joi = require('joi');

/** page ≥ 1 (default 1), limit 1–100 (default 20). */
const paginationQuery = {
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
};

/**
 * Build a query-string schema: pagination plus the endpoint's own filters.
 * Joi converts numeric/boolean strings, so services receive real numbers.
 */
const listQuery = (extraKeys = {}) => Joi.object({ ...paginationQuery, ...extraKeys });

module.exports = { paginationQuery, listQuery };
