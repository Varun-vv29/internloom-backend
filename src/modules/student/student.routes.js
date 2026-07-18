const express = require('express');
const router = express.Router();
const studentController = require('./student.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { updateStudentSchema } = require('./student.validator');

// All routes require authentication
router.use(authenticate);

// Student's own profile
router.get('/me', authorize('STUDENT'), studentController.getMyProfile);
router.put('/me', authorize('STUDENT'), validate(updateStudentSchema), studentController.update);
router.delete('/me', authorize('STUDENT'), studentController.remove);

// Browse students (companies + admins can list/view students)
router.get('/', studentController.list);
router.get('/:id', studentController.getById);

module.exports = router;
