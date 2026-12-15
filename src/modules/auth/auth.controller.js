const authService = require('./auth.service');
const ApiResponse = require('../../utils/ApiResponse');
const catchAsync = require('../../utils/catchAsync');

const register = catchAsync(async (req, res) => {
  const result = await authService.register(req.body, req.ip);
  return ApiResponse.created(res, 'Registration successful. Please verify your email with the OTP.', result);
});

const verifyOtp = catchAsync(async (req, res) => {
  const result = await authService.verifyOtp(req.body);
  return ApiResponse.success(res, 'Email verified successfully', result);
});

const resendOtp = catchAsync(async (req, res) => {
  const result = await authService.resendOtp(req.body);
  return ApiResponse.success(res, result.message, result);
});

const login = catchAsync(async (req, res) => {
  const result = await authService.login(req.body, req.ip);
  return ApiResponse.success(res, 'Login successful', result);
});

const refreshToken = catchAsync(async (req, res) => {
  const result = await authService.refreshAccessToken(req.body.refreshToken);
  return ApiResponse.success(res, 'Token refreshed successfully', result);
});

const logout = catchAsync(async (req, res) => {
  await authService.logout(req.user.id);
  return ApiResponse.success(res, 'Logged out successfully');
});

const getMe = catchAsync(async (req, res) => {
  const user = await authService.getMe(req.user.id, req.user.role);
  return ApiResponse.success(res, 'User profile retrieved', user);
});

module.exports = { register, verifyOtp, resendOtp, login, refreshToken, logout, getMe };
