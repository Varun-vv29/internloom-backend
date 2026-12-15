const prisma = require('../../config/database');
const ApiError = require('../../utils/ApiError');
const {
  JOB_STATUS, APPLICATION_STATUS, APPLICATION_TRANSITIONS, CLOSED_REASON,
} = require('../../utils/constants');
const { createAuditLog } = require('../../middleware/auditLog');
const { notify } = require('../notification/notification.service');

const { isPast } = require('../../utils/jobFilters');

// What a student reads when a company moves their application.
const STATUS_MESSAGE = {
  UNDER_REVIEW: (title) => `Your application for "${title}" is now under review.`,
  SHORTLISTED: (title) => `You've been shortlisted for "${title}".`,
  ACCEPTED: (title) => `Your application for "${title}" was accepted. Congratulations!`,
  REJECTED: (title) => `Your application for "${title}" was not taken forward.`,
};

const OPEN_STATUSES = [APPLICATION_STATUS.SUBMITTED, APPLICATION_STATUS.UNDER_REVIEW, APPLICATION_STATUS.SHORTLISTED];

/**
 * Withdraw one application inside a transaction: mark it WITHDRAWN, give its seat
 * back, and reopen the job only if the system closed it for capacity and the
 * deadline hasn't passed (manual and deadline closures are final).
 */
const releaseApplication = async (tx, application) => {
  // Conditional on the status we read: if the company decided in the meantime,
  // nothing changes and the transaction rolls back with a 409.
  const { count } = await tx.application.updateMany({
    where: { id: application.id, status: application.status },
    data: { status: APPLICATION_STATUS.WITHDRAWN },
  });
  if (count === 0) {
    throw ApiError.conflict('This application changed while you were withdrawing it. Refresh and try again.');
  }
  const updated = await tx.application.findUnique({ where: { id: application.id } });
  const job = await tx.job.update({
    where: { id: application.jobId },
    data: { currentApplicants: { decrement: 1 } },
  });
  if (
    job.status === JOB_STATUS.CLOSED
    && job.closedReason === CLOSED_REASON.CAPACITY
    && !job.deletedAt
    && !isPast(job.deadline)
    && job.maxApplicants && job.currentApplicants < job.maxApplicants
  ) {
    await tx.job.update({
      where: { id: application.jobId },
      data: { status: JOB_STATUS.ACTIVE, closedReason: null },
    });
  }
  return updated;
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

  // Use transaction for concurrency safety. A closure decided here (deadline passed,
  // seats full) must survive, so the transaction returns { rejected } instead of
  // throwing (a throw would roll the closure back); the error is raised after commit.
  const outcome = await prisma.$transaction(async (tx) => {
    const job = await tx.job.findUnique({ where: { id: jobId }, include: { company: { select: { deletedAt: true } } } });
    if (!job || job.deletedAt || job.company.deletedAt) throw ApiError.notFound('Job not found');
    if (job.status !== JOB_STATUS.ACTIVE) {
      throw ApiError.badRequest(`Cannot apply to a ${job.status.toLowerCase()} job. Only active jobs accept applications.`);
    }

    if (isPast(job.deadline)) {
      await tx.job.update({
        where: { id: jobId },
        data: { status: JOB_STATUS.CLOSED, closedReason: CLOSED_REASON.DEADLINE },
      });
      return { rejected: 'This job listing has expired' };
    }

    if (job.maxApplicants && job.currentApplicants >= job.maxApplicants) {
      await tx.job.update({
        where: { id: jobId },
        data: { status: JOB_STATUS.CLOSED, closedReason: CLOSED_REASON.CAPACITY },
      });
      return { rejected: 'This job has reached its maximum number of applicants' };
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
      await tx.job.update({
        where: { id: jobId },
        data: { status: JOB_STATUS.CLOSED, closedReason: CLOSED_REASON.CAPACITY },
      });
    }

    return { application: app };
  });

  if (outcome.rejected) throw ApiError.badRequest(outcome.rejected);
  const { application } = outcome;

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
    const updated = await releaseApplication(tx, application);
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
  // Only move from the status we validated against: a withdrawal or another
  // reviewer landing first makes this a 409 instead of overwriting it.
  const { count } = await prisma.application.updateMany({
    where: { id: applicationId, status: application.status },
    data: { status: newStatus },
  });
  if (count === 0) {
    throw ApiError.conflict('This application changed before your update landed. Refresh and try again.');
  }
  const updated = await prisma.application.findUnique({ where: { id: applicationId } });

  await createAuditLog({
    userId, action: 'UPDATE', entity: 'Application', entityId: applicationId,
    before, after: { status: newStatus }, ipAddress,
  });

  // Notify student
  await notify(
    application.student.userId,
    newStatus === APPLICATION_STATUS.SHORTLISTED ? 'SHORTLISTED' : 'APPLICATION_STATUS',
    'Application Status Updated',
    STATUS_MESSAGE[newStatus](application.job.title),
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
      where, skip, take: limit,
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
      where, skip, take: limit,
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

  // userIds were needed for the access check above; they don't leave the server.
  const { userId: companyUserId, ...company } = application.job.company;
  const { userId: studentUserId, ...student } = application.student;
  return {
    ...application,
    job: { ...application.job, company },
    student: { ...student, skills: JSON.parse(student.skills) },
  };
};

module.exports = {
  apply, withdraw, updateStatus, bulkUpdateStatus, releaseApplication, OPEN_STATUSES,
  getStudentApplications, getJobApplications, getById,
};
