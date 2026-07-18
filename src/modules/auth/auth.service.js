const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const prisma = require('../../config/database');
const env = require('../../config/env');
const ApiError = require('../../utils/ApiError');
const { ROLES } = require('../../utils/constants');
const { createAuditLog } = require('../../middleware/auditLog');

const SALT_ROUNDS = 12;

/**
 * Generate a 6-digit OTP.
 */
const generateOtp = () => {
  return Math.floor(100000 + Math.random() * 900000).toString();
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
  const otpExpiresAt = new Date(Date.now() + env.otp.expiryMinutes * 60 * 1000);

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

  return {
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      isVerified: user.isVerified,
    },
    otp: otpCode, // In production, this would be sent via email, not returned
  };
};

/**
 * Verify OTP for email verification.
 */
const verifyOtp = async ({ email, otp }) => {
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    throw ApiError.notFound('User not found');
  }

  if (user.isVerified) {
    throw ApiError.badRequest('Email is already verified');
  }

  if (!user.otpCode || user.otpCode !== otp) {
    throw ApiError.badRequest('Invalid OTP');
  }

  if (new Date() > user.otpExpiresAt) {
    throw ApiError.badRequest('OTP has expired. Please request a new one');
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { isVerified: true, otpCode: null, otpExpiresAt: null },
  });

  return { message: 'Email verified successfully' };
};

/**
 * Login with email + password. Returns access + refresh tokens.
 */
const login = async ({ email, password }, ipAddress) => {
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || user.deletedAt) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  const isPasswordValid = await bcrypt.compare(password, user.password);
  if (!isPasswordValid) {
    throw ApiError.unauthorized('Invalid email or password');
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

  if (!user) throw ApiError.notFound('User not found');

  const { password, refreshToken, otpCode, otpExpiresAt, ...safeUser } = user;
  return safeUser;
};

module.exports = {
  register,
  verifyOtp,
  login,
  refreshAccessToken,
  logout,
  getMe,
};
