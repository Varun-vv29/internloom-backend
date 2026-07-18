const prisma = require('../../config/database');
const ApiError = require('../../utils/ApiError');
const { JOB_STATUS, JOB_TRANSITIONS } = require('../../utils/constants');
const { createAuditLog } = require('../../middleware/auditLog');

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
 * Get a job by ID.
 */
const getById = async (jobId) => {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    include: {
      company: { select: { id: true, name: true, industry: true, location: true, logoUrl: true } },
    },
  });
  if (!job || job.deletedAt) throw ApiError.notFound('Job not found');

  return { ...job, skillsRequired: JSON.parse(job.skillsRequired) };
};

/**
 * List jobs with filtering and pagination.
 */
const list = async ({ page = 1, limit = 20, status, location, isRemote, experienceLevel, minStipend, search }) => {
  const skip = (page - 1) * limit;
  const where = { deletedAt: null };

  if (status) where.status = status;
  else where.status = JOB_STATUS.ACTIVE; // Default: only active jobs

  if (location) where.location = { contains: location };
  if (isRemote !== undefined) where.isRemote = isRemote === 'true';
  if (experienceLevel) where.experienceLevel = experienceLevel;
  if (minStipend) where.stipend = { gte: parseFloat(minStipend) };
  if (search) where.title = { contains: search };

  const [jobs, total] = await Promise.all([
    prisma.job.findMany({
      where,
      skip,
      take: parseInt(limit),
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
    prisma.job.findMany({ where, skip, take: parseInt(limit), orderBy: { createdAt: 'desc' } }),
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

  const updated = await prisma.job.update({ where: { id: jobId }, data: updateData });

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

  const before = { status: job.status };
  const updated = await prisma.job.update({
    where: { id: jobId },
    data: { status: newStatus },
  });

  await createAuditLog({
    userId, action: 'UPDATE', entity: 'Job', entityId: jobId,
    before, after: { status: newStatus }, ipAddress,
  });

  return { ...updated, skillsRequired: JSON.parse(updated.skillsRequired) };
};

/**
 * Delete a job (only DRAFT jobs can be deleted).
 */
const remove = async (userId, jobId, ipAddress) => {
  const company = await prisma.company.findUnique({ where: { userId } });
  if (!company) throw ApiError.notFound('Company profile not found');

  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) throw ApiError.notFound('Job not found');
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

module.exports = { create, getById, list, listByCompany, update, updateStatus, remove };
