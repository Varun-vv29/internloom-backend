const ApiResponse = require('../../utils/ApiResponse');
const catchAsync = require('../../utils/catchAsync');
const dashboardService = require('./dashboard.service');

/**
 * Dashboard (Bonus D): platform overview plus figures scoped to the caller's role.
 */
const getStats = catchAsync(async (req, res) => {
  const stats = await dashboardService.getStats(req.user);
  return ApiResponse.success(res, 'Dashboard statistics retrieved', stats);
});

module.exports = { getStats };
