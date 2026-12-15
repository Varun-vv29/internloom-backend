const { JOB_STATUS } = require('./constants');

/** Prisma where-clause for jobs students can see and apply to right now. */
const openJobWhere = () => ({
  status: JOB_STATUS.ACTIVE,
  deletedAt: null,
  company: { deletedAt: null },
  OR: [{ deadline: null }, { deadline: { gt: new Date() } }],
});

/** Deadline not passed (or none). */
const notExpired = () => ({ OR: [{ deadline: null }, { deadline: { gt: new Date() } }] });

/** True when a date is set and is now or earlier. */
const isPast = (date) => Boolean(date) && new Date(date) <= new Date();

module.exports = { openJobWhere, notExpired, isPast };
