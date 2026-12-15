/**
 * Application-wide constants and enum validators.
 * SQLite lacks native enums, so we enforce them in the application layer.
 */

const ROLES = {
  STUDENT: 'STUDENT',
  COMPANY: 'COMPANY',
  ADMIN: 'ADMIN',
};

const JOB_STATUS = {
  DRAFT: 'DRAFT',
  ACTIVE: 'ACTIVE',
  CLOSED: 'CLOSED',
};

// Why a job is CLOSED. Only CAPACITY closures may be reopened (by the system, on withdrawal).
const CLOSED_REASON = {
  MANUAL: 'MANUAL',
  CAPACITY: 'CAPACITY',
  DEADLINE: 'DEADLINE',
};

// Valid job status transitions (state machine)
const JOB_TRANSITIONS = {
  DRAFT: ['ACTIVE'],        // Draft can only go to Active
  ACTIVE: ['CLOSED'],       // Active can only go to Closed
  CLOSED: [],               // Closed is terminal — no transitions allowed
};

const APPLICATION_STATUS = {
  SUBMITTED: 'SUBMITTED',
  UNDER_REVIEW: 'UNDER_REVIEW',
  SHORTLISTED: 'SHORTLISTED',
  ACCEPTED: 'ACCEPTED',
  REJECTED: 'REJECTED',
  WITHDRAWN: 'WITHDRAWN',
};

// Valid application status transitions (company-driven, except WITHDRAWN)
const APPLICATION_TRANSITIONS = {
  SUBMITTED: ['UNDER_REVIEW', 'REJECTED'],
  UNDER_REVIEW: ['SHORTLISTED', 'REJECTED'],
  SHORTLISTED: ['ACCEPTED', 'REJECTED'],
  ACCEPTED: [],              // Terminal
  REJECTED: [],              // Terminal
  WITHDRAWN: [],             // Terminal (set by student)
};

const NOTIFICATION_TYPES = {
  APPLICATION_STATUS: 'APPLICATION_STATUS',
  NEW_MATCH: 'NEW_MATCH',
  SHORTLISTED: 'SHORTLISTED',
  PROFILE_REMINDER: 'PROFILE_REMINDER',
  JOB_CLOSED: 'JOB_CLOSED',
};

const EXPERIENCE_LEVELS = ['INTERN', 'JUNIOR', 'MID', 'SENIOR'];
const COMPANY_SIZES = ['STARTUP', 'SMALL', 'MEDIUM', 'LARGE', 'ENTERPRISE'];

module.exports = {
  ROLES,
  JOB_STATUS,
  JOB_TRANSITIONS,
  CLOSED_REASON,
  APPLICATION_STATUS,
  APPLICATION_TRANSITIONS,
  NOTIFICATION_TYPES,
  EXPERIENCE_LEVELS,
  COMPANY_SIZES,
};
