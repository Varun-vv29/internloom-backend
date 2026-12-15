const express = require('express');
const router = express.Router();
const { validateUuidParam } = require('../../middleware/validate');
router.param('id', validateUuidParam);

const notificationController = require('./notification.controller');
const validate = require('../../middleware/validate');
const { authenticate } = require('../../middleware/auth');
const { listNotificationsSchema, bulkMarkReadSchema } = require('./notification.validator');

router.use(authenticate);

router.get('/', validate(listNotificationsSchema, 'query'), notificationController.list);
// Literal paths first, or '/:id/read' would capture id="bulk".
router.patch('/bulk/read', validate(bulkMarkReadSchema), notificationController.bulkMarkAsRead);
router.patch('/read-all', notificationController.markAllAsRead);
router.patch('/:id/read', notificationController.markAsRead);

module.exports = router;
