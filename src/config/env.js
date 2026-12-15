require('dotenv').config();

const int = (value, fallback) => {
  const n = parseInt(value, 10);
  return Number.isNaN(n) ? fallback : n;
};

const nodeEnv = process.env.NODE_ENV || 'development';
// SMTP connection URL, e.g. smtps://user:app-password@smtp.gmail.com:465
const smtpUrl = process.env.SMTP_URL || '';

const env = {
  nodeEnv,
  isTest: nodeEnv === 'test',
  isProduction: nodeEnv === 'production',
  port: int(process.env.PORT, 3000),
  // Number of reverse proxies in front of the API (0 = none). Needed for per-client rate limits.
  trustProxy: int(process.env.TRUST_PROXY, 0),
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN || '15m',
    refreshSecret: process.env.JWT_REFRESH_SECRET,
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },
  mail: {
    url: smtpUrl,
    from: process.env.MAIL_FROM || 'InternLoom <no-reply@internloom.app>',
  },
  // Load the demo accounts on boot when the database has no users yet.
  seedDemo: process.env.SEED_DEMO === 'true',
  otp: {
    // Echo OTPs in API responses. Explicit EXPOSE_OTP wins; otherwise on only outside
    // production and when no mail server is configured. The server warns at boot when on.
    expose: process.env.EXPOSE_OTP !== undefined
      ? process.env.EXPOSE_OTP === 'true'
      : nodeEnv !== 'production' && !smtpUrl,
    expiryMinutes: int(process.env.OTP_EXPIRY_MINUTES, 10),
    maxAttempts: 5,
  },
  rateLimit: {
    windowMs: int(process.env.RATE_LIMIT_WINDOW_MS, 60000),
    maxRequests: int(process.env.RATE_LIMIT_MAX_REQUESTS, 100),
    authMax: int(process.env.AUTH_RATE_LIMIT_MAX, 20),
  },
  matching: {
    scoreThreshold: int(process.env.MATCH_SCORE_THRESHOLD, 60),
  },
};

/**
 * Fail fast on configuration the server cannot run without.
 * Throws an Error naming every missing variable.
 */
const validateEnv = (config = env) => {
  const missing = [];
  if (!config.jwt?.secret) missing.push('JWT_SECRET');
  if (!config.jwt?.refreshSecret) missing.push('JWT_REFRESH_SECRET');
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  if (!config.isProduction) return;
  const problems = [];
  const weak = (s) => s.length < 32 || /your_.*_here/.test(s);
  if (weak(config.jwt.secret)) problems.push('JWT_SECRET must be a random string of at least 32 characters');
  if (weak(config.jwt.refreshSecret)) problems.push('JWT_REFRESH_SECRET must be a random string of at least 32 characters');
  if (config.jwt.secret === config.jwt.refreshSecret) problems.push('JWT_SECRET and JWT_REFRESH_SECRET must be different');
  if (!config.mail?.url && !config.otp?.expose) {
    problems.push('Set SMTP_URL so verification codes can be emailed, or EXPOSE_OTP=true for a demo deployment that shows codes on screen');
  }
  if (problems.length) {
    throw new Error(`Invalid production configuration:\n  - ${problems.join('\n  - ')}`);
  }
};

module.exports = env;
module.exports.validateEnv = validateEnv;
