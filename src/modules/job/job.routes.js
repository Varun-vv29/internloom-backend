const express = require('express');
const router = express.Router();
const jobController = require('./job.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { createJobSchema, updateJobSchema, updateJobStatusSchema } = require('./job.validator');

router.use(authenticate);

// Company job management
router.post('/', authorize('COMPANY'), validate(createJobSchema), jobController.create);
router.get('/my-jobs', authorize('COMPANY'), jobController.listMyJobs);
router.put('/:id', authorize('COMPANY'), validate(updateJobSchema), jobController.update);
router.patch('/:id/status', authorize('COMPANY'), validate(updateJobStatusSchema), jobController.updateStatus);
router.delete('/:id', authorize('COMPANY'), jobController.remove);

// Public (authenticated) browsing
router.get('/', jobController.list);
router.get('/:id', jobController.getById);

module.exports = router;
