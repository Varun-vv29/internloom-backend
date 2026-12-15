const Joi = require('joi');

const LINK_MESSAGES = {
  'string.uri': 'Enter a link that starts with http:// or https://',
  'string.uriCustomScheme': 'Enter a link that starts with http:// or https://',
};
const { listQuery } = require('../../utils/pagination');

const updateStudentSchema = Joi.object({
  name: Joi.string().min(2).max(100),
  college: Joi.string().max(200).allow(null, ''),
  branch: Joi.string().max(100).allow(null, ''),
  graduationYear: Joi.number().integer().min(2000).max(2035).allow(null),
  cgpa: Joi.number().min(0).max(10).allow(null),
  skills: Joi.array().items(Joi.string().max(50)).max(30),
  resumeUrl: Joi.string().uri({ scheme: ['http', 'https'] }).messages(LINK_MESSAGES).max(500).allow(null, ''),
  bio: Joi.string().max(1000).allow(null, ''),
  location: Joi.string().max(200).allow(null, ''),
  preferences: Joi.object({
    preferredLocations: Joi.array().items(Joi.string().max(100)).max(10),
    minStipend: Joi.number().min(0),
    remoteOnly: Joi.boolean(),
    preferredIndustries: Joi.array().items(Joi.string().max(100)).max(10),
  }),
}).min(1).messages({
  'object.min': 'At least one field must be provided for update',
});

const listStudentsQuery = listQuery({
  skills: Joi.string().max(500),
  location: Joi.string().max(200),
  minCgpa: Joi.number().min(0).max(10),
  college: Joi.string().max(200),
  branch: Joi.string().max(100),
});

module.exports = { updateStudentSchema, listStudentsQuery };
