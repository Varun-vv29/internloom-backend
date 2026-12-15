const express = require('express');
const router = express.Router();
const { validateUuidParam } = require('../../middleware/validate');
router.param('id', validateUuidParam);

const studentController = require('./student.controller');
const validate = require('../../middleware/validate');
const { authenticate, authorize } = require('../../middleware/auth');
const { updateStudentSchema, listStudentsQuery } = require('./student.validator');

// All routes require authentication
router.use(authenticate);

// Student's own profile
router.get('/me', authorize('STUDENT'), studentController.getMyProfile);
router.put('/me', authorize('STUDENT'), validate(updateStudentSchema), studentController.update);
router.delete('/me', authorize('STUDENT'), studentController.remove);

// Browse students: companies and admins only. A student may read only their own
// profile by id (enforced in the service).
router.get('/', authorize('COMPANY', 'ADMIN'), validate(listStudentsQuery, 'query'), studentController.list);
router.get('/:id', studentController.getById);

module.exports = router;
