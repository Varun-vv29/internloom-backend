const Joi = require('joi');
const { EXPERIENCE_LEVELS, JOB_STATUS } = require('../../utils/constants');
const { listQuery } = require('../../utils/pagination');

const createJobSchema = Joi.object({
  title: Joi.string().min(3).max(200).required(),
  description: Joi.string().min(10).max(5000).required(),
  requirements: Joi.string().max(3000).allow(null, ''),
  skillsRequired: Joi.array().items(Joi.string().max(50)).min(1).max(20).required(),
  experienceLevel: Joi.string().valid(...EXPERIENCE_LEVELS).allow(null),
  location: Joi.string().max(200).allow(null, ''),
  isRemote: Joi.boolean().default(false),
  stipend: Joi.number().min(0).allow(null),
  deadline: Joi.date().iso().greater('now').allow(null),
  maxApplicants: Joi.number().integer().min(1).allow(null),
  status: Joi.string().valid('DRAFT', 'ACTIVE').default('DRAFT'),
});

const updateJobSchema = Joi.object({
  title: Joi.string().min(3).max(200),
  description: Joi.string().min(10).max(5000),
  requirements: Joi.string().max(3000).allow(null, ''),
  skillsRequired: Joi.array().items(Joi.string().max(50)).min(1).max(20),
  experienceLevel: Joi.string().valid(...EXPERIENCE_LEVELS).allow(null),
  location: Joi.string().max(200).allow(null, ''),
  isRemote: Joi.boolean(),
  stipend: Joi.number().min(0).allow(null),
  deadline: Joi.date().iso().greater('now').allow(null),
  maxApplicants: Joi.number().integer().min(1).allow(null),
}).min(1);

const updateJobStatusSchema = Joi.object({
  status: Joi.string().valid('DRAFT', 'ACTIVE', 'CLOSED').required(),
});

// Public browsing: drafts are private, so only live and closed roles can be listed.
const listJobsQuery = listQuery({
  status: Joi.string().valid(JOB_STATUS.ACTIVE, JOB_STATUS.CLOSED),
  location: Joi.string().max(200),
  isRemote: Joi.boolean(),
  experienceLevel: Joi.string().valid(...EXPERIENCE_LEVELS),
  minStipend: Joi.number().min(0),
  search: Joi.string().trim().max(100).allow(''),
});

const myJobsQuery = listQuery({
  status: Joi.string().valid(...Object.values(JOB_STATUS)),
});

module.exports = { createJobSchema, updateJobSchema, updateJobStatusSchema, listJobsQuery, myJobsQuery };
