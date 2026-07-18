const prisma = require('../../config/database');
const ApiError = require('../../utils/ApiError');
const { JOB_STATUS, APPLICATION_STATUS, APPLICATION_TRANSITIONS } = require('../../utils/constants');
const { createAuditLog } = require('../../middleware/auditLog');

/**
 * Create notification helper.
 */
const notify = async (userId, type, title, message, metadata = {}) => {
  await prisma.notification.create({
    data: { userId, type, title, message, metadata: JSON.stringify(metadata) },
  });
};

/**
 * Apply to a job.
 * - Only ACTIVE jobs
 * - Duplicate prevention (unique constraint)
 * - Concurrency-safe applicant counting (transaction)
 * - Auto-close if max applicants reached
 */
const apply = async (userId, jobId, data, ipAddress) => {
  const student = await prisma.student.findUnique({ where: { userId } });
  if (!student) throw ApiError.notFound('Student profile not found. Create your profile first.');

  // Use transaction for concurrency safety
  const application = await prisma.$transaction(async (tx) => {
    const job = await tx.job.findUnique({ where: { id: jobId } });
    if (!job) throw ApiError.notFound('Job not found');
    if (job.status !== JOB_STATUS.ACTIVE) {
      throw ApiError.badRequest(`Cannot apply to a ${job.status.toLowerCase()} job. Only active jobs accept applications.`);
    }

    // Check deadline
    if (job.deadline && new Date() > new Date(job.deadline)) {
      // Auto-close expired job
      await tx.job.update({ where: { id: jobId }, data: { status: JOB_STATUS.CLOSED } });
      throw ApiError.badRequest('This job listing has expired');
    }

    // Check max applicants
    if (job.maxApplicants && job.currentApplicants >= job.maxApplicants) {
      await tx.job.update({ where: { id: jobId }, data: { status: JOB_STATUS.CLOSED } });
      throw ApiError.badRequest('This job has reached its maximum number of applicants');
    }

    // Check for duplicate (handled by unique constraint, but give better error)
    const existing = await tx.application.findUnique({
      where: { studentId_jobId: { studentId: student.id, jobId } },
    });
    if (existing) {
      if (existing.status === APPLICATION_STATUS.WITHDRAWN) {
        throw ApiError.conflict('You previously withdrew from this job. You cannot reapply.');
      }
      throw ApiError.conflict('You have already applied to this job');
    }

    // Create application & increment applicant count atomically
    const app = await tx.application.create({
      data: {
        studentId: student.id,
        jobId,
        coverLetter: data.coverLetter || null,
      },
    });

    const updatedJob = await tx.job.update({
      where: { id: jobId },
      data: { currentApplicants: { increment: 1 } },
    });

    // Auto-close if max reached after this application
    if (updatedJob.maxApplicants && updatedJob.currentApplicants >= updatedJob.maxApplicants) {
      await tx.job.update({ where: { id: jobId }, data: { status: JOB_STATUS.CLOSED } });
    }

    return app;
  });

  // Audit log
  await createAuditLog({
    userId, action: 'CREATE', entity: 'Application', entityId: application.id,
    after: application, ipAddress,
  });

  // Notify company
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    include: { company: { select: { userId: true, name: true } } },
  });
  if (job) {
    await notify(
      job.company.userId,
      'APPLICATION_STATUS',
      'New Application Received',
      `A student has applied to your job "${job.title}"`,
      { jobId, applicationId: application.id }
    );
  }

  return application;
};

/**
 * Withdraw an application (student action).
 * - Decrements applicant count
 * - Auto-reopens job if it was closed due to max applicants
 */
const withdraw = async (userId, applicationId, ipAddress) => {
  const student = await prisma.student.findUnique({ where: { userId } });
  if (!student) throw ApiError.notFound('Student profile not found');

  const result = await prisma.$transaction(async (tx) => {
    const application = await tx.application.findUnique({ where: { id: applicationId } });
    if (!application) throw ApiError.notFound('Application not found');
    if (application.studentId !== student.id) throw ApiError.forbidden('You can only withdraw your own applications');
    if (application.status === APPLICATION_STATUS.WITHDRAWN) {
      throw ApiError.badRequest('Application is already withdrawn');
    }
    if ([APPLICATION_STATUS.ACCEPTED, APPLICATION_STATUS.REJECTED].includes(application.status)) {
      throw ApiError.badRequest(`Cannot withdraw a ${application.status.toLowerCase()} application`);
    }

    const before = { ...application };

    // Withdraw and decrement count
    const updated = await tx.application.update({
      where: { id: applicationId },
      data: { status: APPLICATION_STATUS.WITHDRAWN },
    });

    const job = await tx.job.update({
      where: { id: application.jobId },
      data: { currentApplicants: { decrement: 1 } },
    });

    // Auto-reopen if job was closed due to max applicants and now has room
    if (job.status === JOB_STATUS.CLOSED && job.maxApplicants && job.currentApplicants < job.maxApplicants) {
      await tx.job.update({
        where: { id: application.jobId },
        data: { status: JOB_STATUS.ACTIVE },
      });
    }

    return { updated, before };
  });

  await createAuditLog({
    userId, action: 'UPDATE', entity: 'Application', entityId: applicationId,
    before: result.before, after: result.updated, ipAddress,
  });

  return result.updated;
};

/**
 * Update application status (company action).
 * Validates state machine transitions.
 */
const updateStatus = async (userId, applicationId, newStatus, ipAddress) => {
  const company = await prisma.company.findUnique({ where: { userId } });
  if (!company) throw ApiError.notFound('Company profile not found');

  const application = await prisma.application.findUnique({
    where: { id: applicationId },
    include: { job: true, student: { select: { userId: true } } },
  });
  if (!application) throw ApiError.notFound('Application not found');
  if (application.job.companyId !== company.id) {
    throw ApiError.forbidden('You can only update applications for your own jobs');
  }

  // Validate transition
  const allowed = APPLICATION_TRANSITIONS[application.status] || [];
  if (!allowed.includes(newStatus)) {
    throw ApiError.badRequest(
      `Invalid status transition: ${application.status} → ${newStatus}. Allowed: [${allowed.join(', ') || 'none'}]`
    );
  }

  const before = { status: application.status };
  const updated = await prisma.application.update({
    where: { id: applicationId },
    data: { status: newStatus },
  });

  await createAuditLog({
    userId, action: 'UPDATE', entity: 'Application', entityId: applicationId,
    before, after: { status: newStatus }, ipAddress,
  });

  // Notify student
  await notify(
    application.student.userId,
    newStatus === APPLICATION_STATUS.SHORTLISTED ? 'SHORTLISTED' : 'APPLICATION_STATUS',
    'Application Status Updated',
    `Your application for "${application.job.title}" has been updated to ${newStatus}`,
    { jobId: application.jobId, applicationId, status: newStatus }
  );

  return updated;
};

/**
 * Bulk update application statuses.
 */
const bulkUpdateStatus = async (userId, applicationIds, newStatus, ipAddress) => {
  const company = await prisma.company.findUnique({ where: { userId } });
  if (!company) throw ApiError.notFound('Company profile not found');

  const results = { success: [], failed: [] };

  for (const appId of applicationIds) {
    try {
      const updated = await updateStatus(userId, appId, newStatus, ipAddress);
      results.success.push({ applicationId: appId, status: updated.status });
    } catch (error) {
      results.failed.push({ applicationId: appId, error: error.message });
    }
  }

  return results;
};

/**
 * Get applications for a student.
 */
const getStudentApplications = async (userId, { page = 1, limit = 20, status }) => {
  const student = await prisma.student.findUnique({ where: { userId } });
  if (!student) throw ApiError.notFound('Student profile not found');

  const skip = (page - 1) * limit;
  const where = { studentId: student.id };
  if (status) where.status = status;

  const [applications, total] = await Promise.all([
    prisma.application.findMany({
      where, skip, take: parseInt(limit),
      orderBy: { appliedAt: 'desc' },
      include: {
        job: {
          include: { company: { select: { id: true, name: true } } },
        },
      },
    }),
    prisma.application.count({ where }),
  ]);

  return { applications, total, page, limit };
};

/**
 * Get applications for a job (company view).
 */
const getJobApplications = async (userId, jobId, { page = 1, limit = 20, status }) => {
  const company = await prisma.company.findUnique({ where: { userId } });
  if (!company) throw ApiError.notFound('Company profile not found');

  const job = await prisma.job.findUnique({ where: { id: jobId } });
  if (!job) throw ApiError.notFound('Job not found');
  if (job.companyId !== company.id) throw ApiError.forbidden('You can only view applications for your own jobs');

  const skip = (page - 1) * limit;
  const where = { jobId };
  if (status) where.status = status;

  const [applications, total] = await Promise.all([
    prisma.application.findMany({
      where, skip, take: parseInt(limit),
      orderBy: { appliedAt: 'desc' },
      include: {
        student: { select: { id: true, name: true, college: true, skills: true, cgpa: true, location: true } },
      },
    }),
    prisma.application.count({ where }),
  ]);

  // Parse student skills
  const result = applications.map((app) => ({
    ...app,
    student: app.student ? { ...app.student, skills: JSON.parse(app.student.skills) } : null,
  }));

  return { applications: result, total, page, limit };
};

/**
 * Get a single application by ID.
 */
const getById = async (userId, applicationId, role) => {
  const application = await prisma.application.findUnique({
    where: { id: applicationId },
    include: {
      job: {
        include: { company: { select: { id: true, name: true, userId: true } } },
      },
      student: { select: { id: true, name: true, userId: true, college: true, skills: true } },
    },
  });

  if (!application) throw ApiError.notFound('Application not found');

  // Authorization: student can view own, company can view for own jobs
  if (role === 'STUDENT' && application.student.userId !== userId) {
    throw ApiError.forbidden('You can only view your own applications');
  }
  if (role === 'COMPANY' && application.job.company.userId !== userId) {
    throw ApiError.forbidden('You can only view applications for your own jobs');
  }

  return {
    ...application,
    student: application.student ? { ...application.student, skills: JSON.parse(application.student.skills) } : null,
  };
};

module.exports = {
  apply, withdraw, updateStatus, bulkUpdateStatus,
  getStudentApplications, getJobApplications, getById,
};
