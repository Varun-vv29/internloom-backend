const express = require('express');
const router = express.Router();
const matchingController = require('./matching.controller');
const { authenticate, authorize } = require('../../middleware/auth');

router.use(authenticate);

// Student: get matched jobs
router.get('/jobs', authorize('STUDENT'), matchingController.matchJobsForStudent);

// Company: get matched candidates for a specific job
router.get('/candidates/:jobId', authorize('COMPANY'), matchingController.matchCandidatesForJob);

module.exports = router;
