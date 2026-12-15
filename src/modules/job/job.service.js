const prisma = require('../../config/database');
const ApiError = require('../../utils/ApiError');
const {
  JOB_STATUS, JOB_TRANSITIONS, CLOSED_REASON, APPLICATION_STATUS, NOTIFICATION_TYPES,
} = require('../../utils/constants');
const { createAuditLog } = require('../../middleware/auditLog');
const { notify } = require('../notification/notification.service');
const { notExpired, isPast } = require('../../utils/jobFilters');
const { ROLES } = require('../../utils/constants');


/**
 * Tell every applicant still in the running that a job has closed.
 */
const notifyApplicantsJobClosed = async (job, reason) => {
  const applications = await prisma.application.findMany({
    where: {
      jobId: job.id,
      status: { notIn: [APPLICATION_STATUS.WITHDRAWN, APPLICATION_STATUS.REJECTED, APPLICATION_STATUS.ACCEPTED] },
    },
    select: { id: true, student: { select: { userId: true } } },
  });
  const why = reason === CLOSED_REASON.DEADLINE ? 'its deadline passed' : 'the company closed it';
  await Promise.all(applications.map((app) => notify(
    app.student.userId,
    NOTIFICATION_TYPES.JOB_CLOSED,
    'A job you applied to has closed',
    `"${job.title}" is no longer taking applications because ${why}. Your application is still on file.`,
    { jobId: job.id, applicationId: app.id, reason },
  )));
};

/**
 * Close every ACTIVE job whose deadline has passed. Returns how many were closed.
 * Runs at server boot and hourly.
 */
const closeExpiredJobs = async () => {
  const expired = await prisma.job.findMany({
    where: { status: JOB_STATUS.ACTIVE, deletedAt: null, deadline: { lte: new Date() } },
    select: { id: true, title: true },
  });
  if (!expired.length) return 0;

  await prisma.job.updateMany({
    where: { id: { in: expired.map((j) => j.id) } },
    data: { status: JOB_STATUS.CLOSED, closedReason: CLOSED_REASON.DEADLINE },
  });
  for (const job of expired) await notifyApplicantsJobClosed(job, CLOSED_REASON.DEADLINE);
  return expired.length;
};

/**
 * Create a new job listing.
 */
const create = async (userId, data, ipAddress) => {
  const company = await prisma.company.findUnique({ where: { userId } });
  if (!company) throw ApiError.notFound('Company profile not found. Create your company profile first.');

  const jobData = {
    ...data,
    companyId: company.id,
    skillsRequired: JSON.stringify(data.skillsRequired),
  };

  const job = await prisma.job.create({ data: jobData });

  await createAuditLog({
    userId, action: 'CREATE', entity: 'Job', entityId: job.id,
    after: job, ipAddress,
  });

  return { ...job, skillsRequired: JSON.parse(job.skillsRequired) };
};

/**
 * Get a job by ID. Drafts are visible only to the company that owns them (and
 * admins); jobs of deleted companies are gone for everyone. Both answer 404 so
 * the job's existence isn't revealed.
 */
const getById = async (jobId, viewer) => {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    include: {
      company: {
        select: { id: true, name: true, industry: true, location: true, logoUrl: true, userId: true, deletedAt: true },
      },
    },
  });
  if (!job || job.deletedAt || job.company.deletedAt) throw ApiError.notFound('Job not found');
  const isOwner = viewer && (viewer.role === ROLES.ADMIN || job.company.userId === viewer.id);
  if (job.status === JOB_STATUS.DRAFT && !isOwner) throw ApiError.notFound('Job not found');

  const { userId, deletedAt, ...company } = job.company;
  return { ...job, company, skillsRequired: JSON.parse(job.skillsRequired) };
};

/**
 * List jobs with filtering and pagination.
 */
const list = async ({ page = 1, limit = 20, status, location, isRemote, experienceLevel, minStipend, search }) => {
  const skip = (page - 1) * limit;
  const where = { deletedAt: null, company: { deletedAt: null } };

  where.status = status || JOB_STATUS.ACTIVE; // Default: only active jobs (DRAFT is refused by the validator)
  const and = [];
  if (where.status === JOB_STATUS.ACTIVE) and.push(notExpired()); // hide lapsed listings

  if (location) where.location = { contains: location };
  if (isRemote !== undefined) where.isRemote = isRemote;
  if (experienceLevel) where.experienceLevel = experienceLevel;
  if (minStipend !== undefined) where.stipend = { gte: minStipend };
  if (search) and.push({ OR: [{ title: { contains: search } }, { description: { contains: search } }] });
  if (and.length) where.AND = and;

  const [jobs, total] = await Promise.all([
    prisma.job.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        company: { select: { id: true, name: true, industry: true, logoUrl: true } },
      },
    }),
    prisma.job.count({ where }),
  ]);

  const result = jobs.map((j) => ({ ...j, skillsRequired: JSON.parse(j.skillsRequired) }));
  return { jobs: result, total, page, limit };
};

/**
 * List jobs by company (owner sees all statuses).
 */
const listByCompany = async (userId, query) => {
  const company = await prisma.company.findUnique({ where: { userId } });
  if (!company) throw ApiError.notFound('Company profile not found');

  const { page = 1, limit = 20, status } = query;
  const skip = (page - 1) * limit;
  const where = { companyId: company.id, deletedAt: null };
  if (status) where.status = status;

  const [jobs, total] = await Promise.all([
    prisma.job.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' } }),
    prisma.job.count({ where }),
  ]);

  const result = jobs.map((j) => ({ ...j, skillsRequired: JSON.parse(j.skillsRequired) }));
  return { jobs: result, total, page, limit };
};

/**
 * Update job details (only by owning company, only if not CLOSED).
 */
const update = async (userId, jobId, data, ipAddress) => {
  const company = await prisma.company.findUnique({ where: { userId } });
  if (!company) throw ApiError.notFound('Company profile not found');

  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job || job.deletedAt) throw ApiError.notFound('Job not found');
  if (job.companyId !== company.id) throw ApiError.forbidden('You can only update your own jobs');
  if (job.status === JOB_STATUS.CLOSED) throw ApiError.badRequest('Cannot update a closed job');

  const before = { ...job };
  const updateData = { ...data };
  if (data.skillsRequired) updateData.skillsRequired = JSON.stringify(data.skillsRequired);

  // One conditional statement: the cap can't drop below the applicant count even
  // if an application lands between our read and this write.
  const guard = { id: jobId, status: { not: JOB_STATUS.CLOSED } };
  if (data.maxApplicants != null) guard.currentApplicants = { lte: data.maxApplicants };
  const { count } = await prisma.job.updateMany({ where: guard, data: updateData });
  if (count === 0) {
    const now = await prisma.job.findUnique({ where: { id: jobId } });
    if (now.status === JOB_STATUS.CLOSED) throw ApiError.badRequest('Cannot update a closed job');
    throw ApiError.badRequest(
      `maxApplicants cannot be lower than the ${now.currentApplicants} applications already received`
    );
  }

  let updated = await prisma.job.findUnique({ where: { id: jobId } });
  // A cap lowered to exactly the applicant count fills the role.
  if (updated.status === JOB_STATUS.ACTIVE && updated.maxApplicants && updated.currentApplicants >= updated.maxApplicants) {
    updated = await prisma.job.update({
      where: { id: jobId },
      data: { status: JOB_STATUS.CLOSED, closedReason: CLOSED_REASON.CAPACITY },
    });
  }

  await createAuditLog({
    userId, action: 'UPDATE', entity: 'Job', entityId: jobId,
    before, after: updated, ipAddress,
  });

  return { ...updated, skillsRequired: JSON.parse(updated.skillsRequired) };
};

/**
 * Update job status with strict state machine validation.
 *
 * Valid transitions:
 *   DRAFT → ACTIVE ✅
 *   ACTIVE → CLOSED ✅
 *   DRAFT → CLOSED ❌
 *   CLOSED → ACTIVE ❌
 *   CLOSED → DRAFT ❌
 */
const updateStatus = async (userId, jobId, newStatus, ipAddress) => {
  const company = await prisma.company.findUnique({ where: { userId } });
  if (!company) throw ApiError.notFound('Company profile not found');

  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job || job.deletedAt) throw ApiError.notFound('Job not found');
  if (job.companyId !== company.id) throw ApiError.forbidden('You can only update your own jobs');

  // Validate state transition
  const allowedTransitions = JOB_TRANSITIONS[job.status] || [];
  if (!allowedTransitions.includes(newStatus)) {
    throw ApiError.badRequest(
      `Invalid status transition: ${job.status} → ${newStatus}. Allowed transitions from ${job.status}: [${allowedTransitions.join(', ') || 'none'}]`
    );
  }
  if (newStatus === JOB_STATUS.ACTIVE && isPast(job.deadline)) {
    throw ApiError.badRequest('The deadline has already passed. Set a future deadline before publishing.');
  }

  const before = { status: job.status, closedReason: job.closedReason };
  const closedReason = newStatus === JOB_STATUS.CLOSED ? CLOSED_REASON.MANUAL : null;
  const updated = await prisma.job.update({
    where: { id: jobId },
    data: { status: newStatus, closedReason },
  });

  await createAuditLog({
    userId, action: 'UPDATE', entity: 'Job', entityId: jobId,
    before, after: { status: newStatus, closedReason }, ipAddress,
  });

  if (newStatus === JOB_STATUS.CLOSED) await notifyApplicantsJobClosed(updated, CLOSED_REASON.MANUAL);

  return { ...updated, skillsRequired: JSON.parse(updated.skillsRequired) };
};

/**
 * Delete a job (only DRAFT jobs can be deleted).
 */
const remove = async (userId, jobId, ipAddress) => {
  const company = await prisma.company.findUnique({ where: { userId } });
  if (!company) throw ApiError.notFound('Company profile not found');

  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job || job.deletedAt) throw ApiError.notFound('Job not found');
  if (job.companyId !== company.id) throw ApiError.forbidden('You can only delete your own jobs');
  if (job.status !== JOB_STATUS.DRAFT) throw ApiError.badRequest('Only draft jobs can be deleted');

  await prisma.job.update({ 
    where: { id: jobId },
    data: { deletedAt: new Date() }
  });

  await createAuditLog({
    userId, action: 'DELETE', entity: 'Job', entityId: jobId,
    before: job, ipAddress,
  });
};

module.exports = {
  create, getById, list, listByCompany, update, updateStatus, remove, closeExpiredJobs, notifyApplicantsJobClosed,
};
