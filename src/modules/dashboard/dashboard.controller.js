const prisma = require('../../config/database');
const ApiResponse = require('../../utils/ApiResponse');
const catchAsync = require('../../utils/catchAsync');

/**
 * Dashboard — Bonus Feature D.
 * Returns aggregate statistics for the platform.
 */
const getStats = catchAsync(async (req, res) => {
  const [
    totalStudents,
    totalCompanies,
    totalJobs,
    activeJobs,
    draftJobs,
    closedJobs,
    totalApplications,
    applicationsByStatus,
    recentApplications,
  ] = await Promise.all([
    prisma.student.count(),
    prisma.company.count(),
    prisma.job.count(),
    prisma.job.count({ where: { status: 'ACTIVE' } }),
    prisma.job.count({ where: { status: 'DRAFT' } }),
    prisma.job.count({ where: { status: 'CLOSED' } }),
    prisma.application.count(),
    prisma.application.groupBy({
      by: ['status'],
      _count: { status: true },
    }),
    prisma.application.findMany({
      take: 10,
      orderBy: { appliedAt: 'desc' },
      select: {
        id: true, status: true, appliedAt: true,
        student: { select: { name: true } },
        job: { select: { title: true } },
      },
    }),
  ]);

  const statusBreakdown = {};
  applicationsByStatus.forEach((item) => {
    statusBreakdown[item.status] = item._count.status;
  });

  return ApiResponse.success(res, 'Dashboard statistics retrieved', {
    overview: {
      totalStudents,
      totalCompanies,
      totalJobs,
      totalApplications,
    },
    jobs: {
      active: activeJobs,
      draft: draftJobs,
      closed: closedJobs,
    },
    applications: {
      byStatus: statusBreakdown,
    },
    recentApplications,
  });
});

module.exports = { getStats };
