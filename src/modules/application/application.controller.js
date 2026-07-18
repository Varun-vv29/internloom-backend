const applicationService = require('./application.service');
const ApiResponse = require('../../utils/ApiResponse');
const catchAsync = require('../../utils/catchAsync');

const apply = catchAsync(async (req, res) => {
  const application = await applicationService.apply(req.user.id, req.params.jobId, req.body, req.ip);
  return ApiResponse.created(res, 'Application submitted successfully', application);
});

const withdraw = catchAsync(async (req, res) => {
  const application = await applicationService.withdraw(req.user.id, req.params.id, req.ip);
  return ApiResponse.success(res, 'Application withdrawn successfully', application);
});

const updateStatus = catchAsync(async (req, res) => {
  const application = await applicationService.updateStatus(req.user.id, req.params.id, req.body.status, req.ip);
  return ApiResponse.success(res, 'Application status updated', application);
});

const bulkUpdateStatus = catchAsync(async (req, res) => {
  const results = await applicationService.bulkUpdateStatus(req.user.id, req.body.applicationIds, req.body.status, req.ip);
  return ApiResponse.success(res, 'Bulk status update completed', results);
});

const getStudentApplications = catchAsync(async (req, res) => {
  const { applications, total, page, limit } = await applicationService.getStudentApplications(req.user.id, req.query);
  return ApiResponse.paginated(res, 'Applications retrieved', applications, page, limit, total);
});

const getJobApplications = catchAsync(async (req, res) => {
  const { applications, total, page, limit } = await applicationService.getJobApplications(req.user.id, req.params.jobId, req.query);
  return ApiResponse.paginated(res, 'Job applications retrieved', applications, page, limit, total);
});

const getById = catchAsync(async (req, res) => {
  const application = await applicationService.getById(req.user.id, req.params.id, req.user.role);
  return ApiResponse.success(res, 'Application retrieved', application);
});

module.exports = { apply, withdraw, updateStatus, bulkUpdateStatus, getStudentApplications, getJobApplications, getById };
