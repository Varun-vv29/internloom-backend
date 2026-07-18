const matchingService = require('./matching.service');
const ApiResponse = require('../../utils/ApiResponse');
const catchAsync = require('../../utils/catchAsync');

const matchJobsForStudent = catchAsync(async (req, res) => {
  const { matches, total, page, limit, warning } = await matchingService.matchJobsForStudent(req.user.id, req.query);
  
  const meta = {
    page: parseInt(page),
    limit: parseInt(limit),
    total,
    totalPages: Math.ceil(total / limit),
  };
  
  if (warning) meta.warning = warning;
  
  return ApiResponse.success(res, 'Job matches retrieved', matches, 200, meta);
});

const matchCandidatesForJob = catchAsync(async (req, res) => {
  const { matches, total, page, limit } = await matchingService.matchCandidatesForJob(req.user.id, req.params.jobId, req.query);
  return ApiResponse.paginated(res, 'Candidate matches retrieved', matches, page, limit, total);
});

module.exports = { matchJobsForStudent, matchCandidatesForJob };
