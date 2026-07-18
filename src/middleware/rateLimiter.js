const rateLimit = require('express-rate-limit');
const env = require('../config/env');

/**
 * Global rate limiter — Bonus Feature A.
 * Limits each IP to RATE_LIMIT_MAX_REQUESTS per RATE_LIMIT_WINDOW_MS.
 * Returns 429 Too Many Requests when exceeded.
 */
const rateLimiter = rateLimit({
  windowMs: env.rateLimit.windowMs,
  max: env.rateLimit.maxRequests,
  standardHeaders: true,     // Return rate limit info in `RateLimit-*` headers
  legacyHeaders: false,      // Disable `X-RateLimit-*` headers
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again later',
    data: null,
  },
});

module.exports = rateLimiter;
