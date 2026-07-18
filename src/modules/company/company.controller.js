const companyService = require('./company.service');
const ApiResponse = require('../../utils/ApiResponse');
const catchAsync = require('../../utils/catchAsync');

const getMyProfile = catchAsync(async (req, res) => {
  const company = await companyService.getMyProfile(req.user.id);
  return ApiResponse.success(res, 'Company profile retrieved', company);
});

const getById = catchAsync(async (req, res) => {
  const company = await companyService.getById(req.params.id);
  return ApiResponse.success(res, 'Company retrieved', company);
});

const list = catchAsync(async (req, res) => {
  const { companies, total, page, limit } = await companyService.list(req.query);
  return ApiResponse.paginated(res, 'Companies retrieved', companies, page, limit, total);
});

const update = catchAsync(async (req, res) => {
  const company = await companyService.update(req.user.id, req.body, req.ip);
  return ApiResponse.success(res, 'Company profile updated', company);
});

const remove = catchAsync(async (req, res) => {
  await companyService.remove(req.user.id, req.ip);
  return ApiResponse.success(res, 'Company profile deleted');
});

module.exports = { getMyProfile, getById, list, update, remove };
