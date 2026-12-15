const express = require('express');
const router = express.Router();
const { validateUuidParam } = require('../../middleware/validate');
router.param('jobId', validateUuidParam);

const matchingController = require('./matching.controller');
const { authenticate, authorize } = require('../../middleware/auth');
const validate = require('../../middleware/validate');
const { matchJobSchema, matchCandidatesSchema } = require('./matching.validator');

router.use(authenticate);

// Student: get matched jobs
router.get('/jobs', authorize('STUDENT'), validate(matchJobSchema, 'query'), matchingController.matchJobsForStudent);

// Company: get matched candidates for a specific job
router.get('/candidates/:jobId', authorize('COMPANY'), validate(matchCandidatesSchema, 'query'), matchingController.matchCandidatesForJob);

module.exports = router;
