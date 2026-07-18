const matchingService = require('./matching.service');
const ApiResponse = require('../../utils/ApiResponse');
const catchAsync = require('../../utils/catchAsync');

const matchJobsForStudent = catchAsync(async (req, res) => {
  const { matches, total, page, limit } = await matchingService.matchJobsForStudent(req.user.id, req.query);
  return ApiResponse.paginated(res, 'Job matches retrieved', matches, page, limit, total);
});

const matchCandidatesForJob = catchAsync(async (req, res) => {
  const { matches, total, page, limit } = await matchingService.matchCandidatesForJob(req.user.id, req.params.jobId, req.query);
  return ApiResponse.paginated(res, 'Candidate matches retrieved', matches, page, limit, total);
});

module.exports = { matchJobsForStudent, matchCandidatesForJob };
