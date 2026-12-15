const prisma = require('../../config/database');
const env = require('../../config/env');
const { ROLES, JOB_STATUS } = require('../../utils/constants');
const { computeCompleteness } = require('../student/student.service');
const { computeMatchScore } = require('../matching/matching.service');

const countBy = (rows, key) => rows.reduce((acc, row) => {
  acc[row[key]] = row._count[key];
  return acc;
}, {});

const { openJobWhere: openJobsWhere } = require('../../utils/jobFilters');

/** Platform-wide counts, safe for every signed-in role (no personal data). */
const platformOverview = async () => {
  const [totalStudents, totalCompanies, totalJobs, activeJobs, draftJobs, closedJobs, totalApplications] = await Promise.all([
    prisma.student.count({ where: { deletedAt: null } }),
    prisma.company.count({ where: { deletedAt: null } }),
    prisma.job.count({ where: { deletedAt: null } }),
    prisma.job.count({ where: openJobsWhere() }),
    prisma.job.count({ where: { status: JOB_STATUS.DRAFT, deletedAt: null } }),
    prisma.job.count({ where: { status: JOB_STATUS.CLOSED, deletedAt: null } }),
    prisma.application.count(),
  ]);
  const byStatusRows = await prisma.application.groupBy({ by: ['status'], _count: { status: true } });
  return {
    overview: { totalStudents, totalCompanies, totalJobs, totalApplications },
    jobs: { active: activeJobs, draft: draftJobs, closed: closedJobs },
    applications: { byStatus: countBy(byStatusRows, 'status') },
  };
};

const studentStats = async (userId) => {
  const student = await prisma.student.findUnique({ where: { userId } });
  if (!student) return null;

  const [byStatusRows, openJobs, unreadNotifications] = await Promise.all([
    prisma.application.groupBy({ by: ['status'], where: { studentId: student.id }, _count: { status: true } }),
    prisma.job.findMany({ where: openJobsWhere() }),
    prisma.notification.count({ where: { userId, isRead: false } }),
  ]);
  const byStatus = countBy(byStatusRows, 'status');
  const strongMatches = openJobs
    .filter((job) => computeMatchScore(student, job).totalScore >= env.matching.scoreThreshold).length;

  return {
    profileCompleteness: computeCompleteness(student),
    applications: { total: Object.values(byStatus).reduce((a, b) => a + b, 0), byStatus },
    strongMatches,
    unreadNotifications,
  };
};

const companyStats = async (userId) => {
  const company = await prisma.company.findUnique({ where: { userId } });
  if (!company) return null;

  const ownJobs = { job: { companyId: company.id } };
  const [jobRows, byStatusRows, recentApplications, unreadNotifications] = await Promise.all([
    prisma.job.groupBy({ by: ['status'], where: { companyId: company.id, deletedAt: null }, _count: { status: true } }),
    prisma.application.groupBy({ by: ['status'], where: ownJobs, _count: { status: true } }),
    prisma.application.findMany({
      where: ownJobs,
      take: 10,
      orderBy: { appliedAt: 'desc' },
      select: {
        id: true, status: true, appliedAt: true,
        student: { select: { id: true, name: true } },
        job: { select: { id: true, title: true } },
      },
    }),
    prisma.notification.count({ where: { userId, isRead: false } }),
  ]);
  const byStatus = countBy(byStatusRows, 'status');

  return {
    jobs: { DRAFT: 0, ACTIVE: 0, CLOSED: 0, ...countBy(jobRows, 'status') },
    applications: { total: Object.values(byStatus).reduce((a, b) => a + b, 0), byStatus },
    recentApplications,
    unreadNotifications,
  };
};

/**
 * Dashboard payload: platform overview for everyone, plus `me` scoped to the caller.
 * Admins additionally get platform-wide recent applications.
 */
const getStats = async (user) => {
  const platform = await platformOverview();
  if (user.role === ROLES.STUDENT) return { ...platform, me: await studentStats(user.id) };
  if (user.role === ROLES.COMPANY) return { ...platform, me: await companyStats(user.id) };

  const recentApplications = await prisma.application.findMany({
    take: 10,
    orderBy: { appliedAt: 'desc' },
    select: {
      id: true, status: true, appliedAt: true,
      student: { select: { name: true } },
      job: { select: { title: true } },
    },
  });
  return { ...platform, me: null, recentApplications };
};

module.exports = { getStats };
