const Joi = require('joi');
const { listQuery } = require('../../utils/pagination');

const listNotificationsSchema = listQuery({
  type: Joi.string().valid('APPLICATION_STATUS', 'NEW_MATCH', 'SHORTLISTED', 'PROFILE_REMINDER', 'JOB_CLOSED'),
  isRead: Joi.boolean(),
});

const bulkMarkReadSchema = Joi.object({
  notificationIds: Joi.array().items(Joi.string().uuid()).min(1).max(100).required(),
});

module.exports = { listNotificationsSchema, bulkMarkReadSchema };
