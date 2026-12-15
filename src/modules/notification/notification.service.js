const prisma = require('../../config/database');
const ApiError = require('../../utils/ApiError');

/**
 * Create a notification. metadata is stored as a JSON string.
 */
const notify = (userId, type, title, message, metadata = {}, client = prisma) => client.notification.create({
  data: { userId, type, title, message, metadata: JSON.stringify(metadata) },
});

/**
 * List notifications for authenticated user with pagination and filters.
 */
const list = async (userId, { page = 1, limit = 20, type, isRead }) => {
  const skip = (page - 1) * limit;
  const where = { userId };
  if (type) where.type = type;
  if (isRead !== undefined) where.isRead = isRead;

  const [notifications, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where, skip, take: limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId, isRead: false } }),
  ]);

  const result = notifications.map((n) => ({
    ...n,
    metadata: JSON.parse(n.metadata),
  }));

  return { notifications: result, total, unreadCount, page, limit };
};

/**
 * Mark a single notification as read.
 */
const markAsRead = async (userId, notificationId) => {
  const notification = await prisma.notification.findUnique({ where: { id: notificationId } });
  if (!notification) throw ApiError.notFound('Notification not found');
  if (notification.userId !== userId) throw ApiError.forbidden('You can only access your own notifications');

  return prisma.notification.update({
    where: { id: notificationId },
    data: { isRead: true },
  });
};

/**
 * Bulk mark notifications as read.
 */
const bulkMarkAsRead = async (userId, notificationIds) => {
  const result = await prisma.notification.updateMany({
    where: {
      id: { in: notificationIds },
      userId, // Security: only own notifications
    },
    data: { isRead: true },
  });

  return { updated: result.count };
};

/**
 * Mark all notifications as read.
 */
const markAllAsRead = async (userId) => {
  const result = await prisma.notification.updateMany({
    where: { userId, isRead: false },
    data: { isRead: true },
  });

  return { updated: result.count };
};

module.exports = { notify, list, markAsRead, bulkMarkAsRead, markAllAsRead };
