const rateLimit = require('express-rate-limit');
const env = require('../config/env');

const message = (text) => ({ success: false, message: text, data: null });

/**
 * Global rate limiter (Bonus A): RATE_LIMIT_MAX_REQUESTS per RATE_LIMIT_WINDOW_MS per IP.
 * Disabled under NODE_ENV=test so suites can make many requests.
 */
const rateLimiter = rateLimit({
  windowMs: env.rateLimit.windowMs,
  max: env.rateLimit.maxRequests,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.isTest,
  message: message('Too many requests from this IP, please try again later'),
});

/**
 * Stricter limiter for credential and OTP endpoints: AUTH_RATE_LIMIT_MAX per window per IP.
 */
const authLimiter = rateLimit({
  windowMs: env.rateLimit.windowMs,
  max: env.rateLimit.authMax,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.isTest,
  message: message('Too many sign-in attempts. Wait a minute and try again'),
});

module.exports = rateLimiter;
module.exports.authLimiter = authLimiter;
