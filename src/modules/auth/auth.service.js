const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const prisma = require('../../config/database');
const env = require('../../config/env');
const ApiError = require('../../utils/ApiError');
const { ROLES } = require('../../utils/constants');
const { createAuditLog } = require('../../middleware/auditLog');
const mailer = require('../../utils/mailer');
const logger = require('../../utils/logger');

const SALT_ROUNDS = 12;
// A valid bcrypt hash of a random string, compared against when no user matches.
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), SALT_ROUNDS);

/**
 * Generate a 6-digit OTP.
 */
const generateOtp = () => crypto.randomInt(100000, 1000000).toString();

const otpExpiry = () => new Date(Date.now() + env.otp.expiryMinutes * 60 * 1000);

/** The OTP is echoed in API responses only when EXPOSE_OTP allows it. */
const exposeOtp = (otp) => (env.otp.expose ? { otp } : {});

/** Email the code. Resolves true when sent or when no mail server is configured. */
const deliverOtp = async (email, code) => {
  try {
    await mailer.sendVerificationCode({ to: email, code });
    return true;
  } catch (err) {
    logger.error('Verification email failed', { error: err.message });
    return false;
  }
};

/** Parse a profile's JSON-string columns for API output. */
const parseProfile = (profile) => {
  if (!profile) return profile;
  const out = { ...profile };
  if (typeof out.skills === 'string') out.skills = JSON.parse(out.skills);
  if (typeof out.preferences === 'string') out.preferences = JSON.parse(out.preferences);
  return out;
};

/**
 * Generate JWT access token.
 */
const generateAccessToken = (userId, role) => {
  return jwt.sign({ userId, role }, env.jwt.secret, { expiresIn: env.jwt.expiresIn });
};

/**
 * Generate JWT refresh token.
 */
const generateRefreshToken = (userId) => {
  return jwt.sign({ userId }, env.jwt.refreshSecret, { expiresIn: env.jwt.refreshExpiresIn });
};

/**
 * Register a new user (student or company).
 * Creates the user record + an empty profile record based on role.
 * Generates OTP for email verification.
 */
const register = async ({ email, password, role, name }, ipAddress) => {
  // Check if user already exists
  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    throw ApiError.conflict('A user with this email already exists');
  }

  // Hash password
  const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

  // Generate OTP
  const otpCode = generateOtp();
  const otpExpiresAt = otpExpiry();

  // Create user + profile in a transaction
  const user = await prisma.$transaction(async (tx) => {
    const newUser = await tx.user.create({
      data: {
        email,
        password: hashedPassword,
        role,
        otpCode,
        otpExpiresAt,
      },
    });

    // Create role-specific profile
    if (role === ROLES.STUDENT) {
      await tx.student.create({
        data: { userId: newUser.id, name },
      });
    } else if (role === ROLES.COMPANY) {
      await tx.company.create({
        data: { userId: newUser.id, name },
      });
    }

    return newUser;
  });

  // Audit log
  await createAuditLog({
    userId: user.id,
    action: 'CREATE',
    entity: 'User',
    entityId: user.id,
    after: { email, role },
    ipAddress,
  });

  // A failed email doesn't undo the sign-up: the verify page can ask for a new code.
  await deliverOtp(email, otpCode);

  return {
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      isVerified: user.isVerified,
    },
    ...exposeOtp(otpCode), // Only when EXPOSE_OTP is on; otherwise the code is emailed
  };
};

/**
 * Verify OTP for email verification.
 */
const verifyOtp = async ({ email, otp }) => {
  const user = await prisma.user.findUnique({ where: { email } });

  // Unknown and deleted accounts get the same answer as a wrong code.
  if (!user || user.deletedAt) {
    throw ApiError.badRequest('Invalid OTP');
  }

  if (user.isVerified) {
    throw ApiError.badRequest('Email is already verified');
  }

  if (!user.otpCode) {
    throw ApiError.badRequest('No active code. Please request a new one');
  }

  // Every guess, right or wrong, first spends one attempt with a conditional update.
  // Only guesses that win an attempt are compared with the code, so a parallel
  // batch gets at most maxAttempts comparisons per issued code.
  const max = env.otp.maxAttempts;
  const spent = await prisma.user.updateMany({
    where: { id: user.id, otpCode: { not: null }, otpAttempts: { lt: max } },
    data: { otpAttempts: { increment: 1 } },
  });
  if (spent.count === 0) {
    throw ApiError.badRequest('Too many wrong codes. Please request a new one');
  }

  // Verify only if the code is still the live one and unexpired at write time.
  const verified = await prisma.user.updateMany({
    where: { id: user.id, otpCode: otp, otpExpiresAt: { gt: new Date() } },
    data: { isVerified: true, otpCode: null, otpExpiresAt: null, otpAttempts: 0 },
  });
  if (verified.count === 1) return { message: 'Email verified successfully' };

  const now = await prisma.user.findUnique({ where: { id: user.id } });
  if (now.otpCode === otp) {
    throw ApiError.badRequest('OTP has expired. Please request a new one');
  }
  if (now.otpAttempts >= max && now.otpCode) {
    await prisma.user.updateMany({ where: { id: user.id, otpAttempts: { gte: max } }, data: { otpCode: null, otpExpiresAt: null } });
    throw ApiError.badRequest('Invalid OTP. That was the last try, so request a new code');
  }
  throw ApiError.badRequest('Invalid OTP');
};

/**
 * Issue a fresh OTP for an unverified user (the previous one stops working).
 */
const RESEND_MESSAGE = 'If that email has an account waiting for verification, a new code is on its way';

const resendOtp = async ({ email }) => {
  const user = await prisma.user.findUnique({ where: { email } });
  // Same answer whether or not the account exists.
  if (!user || user.deletedAt) return { message: RESEND_MESSAGE };
  if (user.isVerified) throw ApiError.badRequest('Email is already verified');

  const otpCode = generateOtp();
  await prisma.user.update({
    where: { id: user.id },
    data: { otpCode, otpExpiresAt: otpExpiry(), otpAttempts: 0 },
  });

  if (!(await deliverOtp(email, otpCode))) {
    throw new ApiError(503, "We couldn't send the email right now. Try again in a minute");
  }
  return { message: RESEND_MESSAGE, ...exposeOtp(otpCode) };
};

/**
 * Login with email + password. Returns access + refresh tokens.
 */
const login = async ({ email, password }, ipAddress) => {
  const user = await prisma.user.findUnique({ where: { email } });

  // Always run bcrypt so response time doesn't reveal whether the account exists.
  const isPasswordValid = await bcrypt.compare(password, user?.password || DUMMY_HASH);
  if (!user || user.deletedAt || !isPasswordValid) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  if (!user.isVerified) {
    throw ApiError.forbidden(
      'Verify your email before signing in. Use the 6-digit code from registration, or request a new one.',
      'EMAIL_NOT_VERIFIED',
    );
  }

  // Generate tokens
  const accessToken = generateAccessToken(user.id, user.role);
  const refreshToken = generateRefreshToken(user.id);

  // Store hashed refresh token
  const hashedRefreshToken = await bcrypt.hash(refreshToken, SALT_ROUNDS);
  await prisma.user.update({
    where: { id: user.id },
    data: { refreshToken: hashedRefreshToken },
  });

  return {
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      isVerified: user.isVerified,
    },
    accessToken,
    refreshToken,
  };
};

/**
 * Refresh access token using a valid refresh token.
 */
const refreshAccessToken = async (refreshToken) => {
  try {
    const decoded = jwt.verify(refreshToken, env.jwt.refreshSecret);

    const user = await prisma.user.findUnique({ where: { id: decoded.userId } });
    if (!user || user.deletedAt || !user.refreshToken) {
      throw ApiError.unauthorized('Invalid refresh token');
    }

    // Verify the refresh token matches stored hash
    const isValid = await bcrypt.compare(refreshToken, user.refreshToken);
    if (!isValid) {
      throw ApiError.unauthorized('Invalid refresh token');
    }

    // Generate new tokens
    const newAccessToken = generateAccessToken(user.id, user.role);
    const newRefreshToken = generateRefreshToken(user.id);

    // Update stored refresh token
    const hashedRefreshToken = await bcrypt.hash(newRefreshToken, SALT_ROUNDS);
    await prisma.user.update({
      where: { id: user.id },
      data: { refreshToken: hashedRefreshToken },
    });

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
    };
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      throw ApiError.unauthorized('Invalid or expired refresh token');
    }
    throw error;
  }
};

/**
 * Logout — invalidate refresh token.
 */
const logout = async (userId) => {
  await prisma.user.update({
    where: { id: userId },
    data: { refreshToken: null },
  });
};

/**
 * Get current user profile.
 */
const getMe = async (userId, role) => {
  const include = {};
  if (role === ROLES.STUDENT) include.student = true;
  if (role === ROLES.COMPANY) include.company = true;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include,
  });

  if (!user || user.deletedAt) throw ApiError.notFound('User not found');

  const { password, refreshToken, otpCode, otpExpiresAt, otpAttempts, ...safeUser } = user;
  if (safeUser.student) safeUser.student = parseProfile(safeUser.student);
  return safeUser;
};

module.exports = {
  register,
  verifyOtp,
  resendOtp,
  login,
  refreshAccessToken,
  logout,
  getMe,
};
