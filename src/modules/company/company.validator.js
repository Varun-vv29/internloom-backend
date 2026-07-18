const Joi = require('joi');
const { COMPANY_SIZES } = require('../../utils/constants');

const updateCompanySchema = Joi.object({
  name: Joi.string().min(2).max(200),
  industry: Joi.string().max(100).allow(null, ''),
  website: Joi.string().uri().max(500).allow(null, ''),
  location: Joi.string().max(200).allow(null, ''),
  description: Joi.string().max(2000).allow(null, ''),
  logoUrl: Joi.string().uri().max(500).allow(null, ''),
  size: Joi.string().valid(...COMPANY_SIZES).allow(null),
  foundedYear: Joi.number().integer().min(1800).max(new Date().getFullYear()).allow(null),
}).min(1);

module.exports = { updateCompanySchema };
