const prisma = require('../config/database');
const logger = require('../utils/logger');

/**
 * Audit Log Middleware — Bonus Feature C.
 * Logs every mutating request (POST, PUT, PATCH, DELETE) with before/after snapshots.
 *
 * Usage: Applied globally or per-route. The actual logging happens via the
 * auditLog utility function called from services after mutations.
 */

/**
 * Create an audit log entry.
 * Called from service layer after successful mutations.
 *
 * @param {Object} params
 * @param {string} params.userId - Who performed the action
 * @param {string} params.action - CREATE | UPDATE | DELETE
 * @param {string} params.entity - Model name (User, Student, Job, etc.)
 * @param {string} params.entityId - ID of the affected record
 * @param {Object} params.before - State before change (null for CREATE)
 * @param {Object} params.after - State after change (null for DELETE)
 * @param {string} params.ipAddress - Request IP
 */
const createAuditLog = async ({ userId, action, entity, entityId, before = null, after = null, ipAddress = null }) => {
  try {
    await prisma.auditLog.create({
      data: {
        userId,
        action,
        entity,
        entityId,
        before: before ? JSON.stringify(before) : null,
        after: after ? JSON.stringify(after) : null,
        ipAddress,
      },
    });
  } catch (error) {
    // Audit logging should never crash the main request
    logger.error('Failed to create audit log', { error: error.message, entity, entityId });
  }
};

module.exports = { createAuditLog };
