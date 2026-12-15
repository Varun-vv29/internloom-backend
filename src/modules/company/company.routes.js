const express = require('express');
const router = express.Router();
const { validateUuidParam } = require('../../middleware/validate');
router.param('id', validateUuidParam);

const companyController = require('./company.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { updateCompanySchema, listCompaniesQuery } = require('./company.validator');

router.use(authenticate);

router.get('/me', authorize('COMPANY'), companyController.getMyProfile);
router.put('/me', authorize('COMPANY'), validate(updateCompanySchema), companyController.update);
router.delete('/me', authorize('COMPANY'), companyController.remove);

router.get('/', validate(listCompaniesQuery, 'query'), companyController.list);
router.get('/:id', companyController.getById);

module.exports = router;
