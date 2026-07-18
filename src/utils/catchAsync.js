/**
 * Wraps async route handlers to catch errors and forward to Express error handler.
 * Eliminates repetitive try/catch in every controller.
 */
const catchAsync = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

module.exports = catchAsync;
