const jobService = require('./job.service');
const ApiResponse = require('../../utils/ApiResponse');
const catchAsync = require('../../utils/catchAsync');

const create = catchAsync(async (req, res) => {
  const job = await jobService.create(req.user.id, req.body, req.ip);
  return ApiResponse.created(res, 'Job created successfully', job);
});

const getById = catchAsync(async (req, res) => {
  const job = await jobService.getById(req.params.id, req.user);
  return ApiResponse.success(res, 'Job retrieved', job);
});

const list = catchAsync(async (req, res) => {
  const { jobs, total, page, limit } = await jobService.list(req.query);
  return ApiResponse.paginated(res, 'Jobs retrieved', jobs, page, limit, total);
});

const listMyJobs = catchAsync(async (req, res) => {
  const { jobs, total, page, limit } = await jobService.listByCompany(req.user.id, req.query);
  return ApiResponse.paginated(res, 'Company jobs retrieved', jobs, page, limit, total);
});

const update = catchAsync(async (req, res) => {
  const job = await jobService.update(req.user.id, req.params.id, req.body, req.ip);
  return ApiResponse.success(res, 'Job updated successfully', job);
});

const updateStatus = catchAsync(async (req, res) => {
  const job = await jobService.updateStatus(req.user.id, req.params.id, req.body.status, req.ip);
  return ApiResponse.success(res, 'Job status updated successfully', job);
});

const remove = catchAsync(async (req, res) => {
  await jobService.remove(req.user.id, req.params.id, req.ip);
  return ApiResponse.success(res, 'Job deleted successfully');
});

module.exports = { create, getById, list, listMyJobs, update, updateStatus, remove };
