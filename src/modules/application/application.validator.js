const Joi = require('joi');
const { APPLICATION_STATUS } = require('../../utils/constants');
const { listQuery } = require('../../utils/pagination');

const applySchema = Joi.object({
  coverLetter: Joi.string().max(2000).allow(null, ''),
});

const updateStatusSchema = Joi.object({
  status: Joi.string().valid(
    APPLICATION_STATUS.UNDER_REVIEW,
    APPLICATION_STATUS.SHORTLISTED,
    APPLICATION_STATUS.ACCEPTED,
    APPLICATION_STATUS.REJECTED
  ).required(),
});

const bulkUpdateStatusSchema = Joi.object({
  applicationIds: Joi.array().items(Joi.string().uuid()).min(1).max(50).required(),
  status: Joi.string().valid(
    APPLICATION_STATUS.UNDER_REVIEW,
    APPLICATION_STATUS.SHORTLISTED,
    APPLICATION_STATUS.ACCEPTED,
    APPLICATION_STATUS.REJECTED
  ).required(),
});

const listApplicationsQuery = listQuery({
  status: Joi.string().valid(...Object.values(APPLICATION_STATUS)),
});

module.exports = { applySchema, updateStatusSchema, bulkUpdateStatusSchema, listApplicationsQuery };
