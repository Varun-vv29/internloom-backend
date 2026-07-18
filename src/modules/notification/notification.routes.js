const express = require('express');
const router = express.Router();
const notificationController = require('./notification.controller');
const validate = require('../../middleware/validate');
const { authenticate } = require('../../middleware/auth');
const { listNotificationsSchema, bulkMarkReadSchema } = require('./notification.validator');

router.use(authenticate);

router.get('/', validate(listNotificationsSchema, 'query'), notificationController.list);
router.patch('/:id/read', notificationController.markAsRead);
router.patch('/bulk/read', validate(bulkMarkReadSchema), notificationController.bulkMarkAsRead);
router.patch('/read-all', notificationController.markAllAsRead);

module.exports = router;
