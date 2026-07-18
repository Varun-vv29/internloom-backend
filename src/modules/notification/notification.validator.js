const Joi = require('joi');

const listNotificationsSchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  type: Joi.string().valid('APPLICATION_STATUS', 'NEW_MATCH', 'SHORTLISTED', 'PROFILE_REMINDER', 'JOB_CLOSED'),
  isRead: Joi.string().valid('true', 'false'),
});

const bulkMarkReadSchema = Joi.object({
  notificationIds: Joi.array().items(Joi.string().uuid()).min(1).max(100).required(),
});

module.exports = { listNotificationsSchema, bulkMarkReadSchema };
