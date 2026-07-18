const express = require('express');
const router = express.Router();
const appController = require('./application.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { applySchema, updateStatusSchema, bulkUpdateStatusSchema } = require('./application.validator');

router.use(authenticate);

// Student actions
router.post('/jobs/:jobId/apply', authorize('STUDENT'), validate(applySchema), appController.apply);
router.get('/my-applications', authorize('STUDENT'), appController.getStudentApplications);

// Company actions — bulk MUST come before /:id to avoid route conflict
router.patch('/bulk/status', authorize('COMPANY'), validate(bulkUpdateStatusSchema), appController.bulkUpdateStatus);
router.get('/jobs/:jobId', authorize('COMPANY'), appController.getJobApplications);
router.patch('/:id/status', authorize('COMPANY'), validate(updateStatusSchema), appController.updateStatus);

// Student withdraw (after bulk to avoid conflict)
router.patch('/:id/withdraw', authorize('STUDENT'), appController.withdraw);

// Shared
router.get('/:id', appController.getById);

module.exports = router;
