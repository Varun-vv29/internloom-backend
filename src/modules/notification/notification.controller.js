const notificationService = require('./notification.service');
const ApiResponse = require('../../utils/ApiResponse');
const catchAsync = require('../../utils/catchAsync');

const list = catchAsync(async (req, res) => {
  const { notifications, total, unreadCount, page, limit } = await notificationService.list(req.user.id, req.query);
  return ApiResponse.paginated(res, 'Notifications retrieved', { notifications, unreadCount }, page, limit, total);
});

const markAsRead = catchAsync(async (req, res) => {
  await notificationService.markAsRead(req.user.id, req.params.id);
  return ApiResponse.success(res, 'Notification marked as read');
});

const bulkMarkAsRead = catchAsync(async (req, res) => {
  const result = await notificationService.bulkMarkAsRead(req.user.id, req.body.notificationIds);
  return ApiResponse.success(res, 'Notifications marked as read', result);
});

const markAllAsRead = catchAsync(async (req, res) => {
  const result = await notificationService.markAllAsRead(req.user.id);
  return ApiResponse.success(res, 'All notifications marked as read', result);
});

module.exports = { list, markAsRead, bulkMarkAsRead, markAllAsRead };
