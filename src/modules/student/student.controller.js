const studentService = require('./student.service');
const ApiResponse = require('../../utils/ApiResponse');
const catchAsync = require('../../utils/catchAsync');

const getMyProfile = catchAsync(async (req, res) => {
  const student = await studentService.getMyProfile(req.user.id);
  return ApiResponse.success(res, 'Student profile retrieved', student);
});

const getById = catchAsync(async (req, res) => {
  const student = await studentService.getById(req.params.id, req.user);
  return ApiResponse.success(res, 'Student profile retrieved', student);
});

const list = catchAsync(async (req, res) => {
  const { students, total, page, limit } = await studentService.list(req.query);
  return ApiResponse.paginated(res, 'Students retrieved', students, page, limit, total);
});

const update = catchAsync(async (req, res) => {
  const student = await studentService.update(req.user.id, req.body, req.ip);
  return ApiResponse.success(res, 'Student profile updated', student);
});

const remove = catchAsync(async (req, res) => {
  await studentService.remove(req.user.id, req.ip);
  return ApiResponse.success(res, 'Student profile deleted');
});

module.exports = { getMyProfile, getById, list, update, remove };
