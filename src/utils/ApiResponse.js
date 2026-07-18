/**
 * Consistent API response wrapper.
 * Every response follows: { success, message, data, meta }
 */
class ApiResponse {
  constructor(statusCode, message, data = null, meta = null) {
    this.success = statusCode < 400;
    this.message = message;
    this.data = data;
    if (meta) this.meta = meta;
  }

  static success(res, message, data = null, statusCode = 200, meta = null) {
    const response = new ApiResponse(statusCode, message, data, meta);
    return res.status(statusCode).json(response);
  }

  static created(res, message, data = null) {
    return ApiResponse.success(res, message, data, 201);
  }

  static paginated(res, message, data, page, limit, total) {
    const meta = {
      page: parseInt(page),
      limit: parseInt(limit),
      total,
      totalPages: Math.ceil(total / limit),
    };
    return ApiResponse.success(res, message, data, 200, meta);
  }
}

module.exports = ApiResponse;
