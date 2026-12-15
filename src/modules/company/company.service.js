const prisma = require('../../config/database');
const ApiError = require('../../utils/ApiError');
const { createAuditLog } = require('../../middleware/auditLog');
const { JOB_STATUS, CLOSED_REASON } = require('../../utils/constants');

/** What other users may see of a company: no owner id, no deletion marker. */
const publicCompany = ({ userId, deletedAt, ...company }) => company;

const getMyProfile = async (userId) => {
  const company = await prisma.company.findUnique({
    where: { userId },
    include: {
      jobs: { where: { deletedAt: null }, select: { id: true, title: true, status: true, createdAt: true } },
    },
  });
  if (!company || company.deletedAt) throw ApiError.notFound('Company profile not found');
  return company;
};

const getById = async (companyId) => {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    include: { jobs: { where: { status: JOB_STATUS.ACTIVE, deletedAt: null }, select: { id: true, title: true, status: true, location: true, stipend: true } } },
  });
  if (!company || company.deletedAt) throw ApiError.notFound('Company not found');
  return publicCompany(company);
};

const list = async ({ page = 1, limit = 20, industry, location, size }) => {
  const skip = (page - 1) * limit;
  const where = { deletedAt: null };
  if (industry) where.industry = { contains: industry };
  if (location) where.location = { contains: location };
  if (size) where.size = size;

  const [companies, total] = await Promise.all([
    prisma.company.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' } }),
    prisma.company.count({ where }),
  ]);

  return { companies: companies.map(publicCompany), total, page, limit };
};

const update = async (userId, data, ipAddress) => {
  const company = await prisma.company.findUnique({ where: { userId } });
  if (!company || company.deletedAt) throw ApiError.notFound('Company profile not found');

  const before = { ...company };
  const updated = await prisma.company.update({ where: { userId }, data });

  await createAuditLog({
    userId, action: 'UPDATE', entity: 'Company', entityId: company.id,
    before, after: updated, ipAddress,
  });

  return updated;
};

const remove = async (userId, ipAddress) => {
  const company = await prisma.company.findUnique({ where: { userId } });
  if (!company || company.deletedAt) throw ApiError.notFound('Company profile not found');

  // Soft delete, like students: keep history (applications, audit log) intact.
  const now = new Date();
  const closing = await prisma.job.findMany({
    where: { companyId: company.id, status: JOB_STATUS.ACTIVE, deletedAt: null },
    select: { id: true, title: true },
  });
  await prisma.$transaction([
    prisma.job.updateMany({
      where: { companyId: company.id, status: JOB_STATUS.ACTIVE, deletedAt: null },
      data: { status: JOB_STATUS.CLOSED, closedReason: CLOSED_REASON.MANUAL },
    }),
    prisma.job.updateMany({
      where: { companyId: company.id, status: JOB_STATUS.DRAFT, deletedAt: null },
      data: { deletedAt: now },
    }),
    prisma.company.update({ where: { id: company.id }, data: { deletedAt: now } }),
    prisma.user.update({ where: { id: userId }, data: { deletedAt: now, refreshToken: null } }),
  ]);

  // Lazy require: job.service → notification.service only, but keep it explicit.
  const { notifyApplicantsJobClosed } = require('../job/job.service');
  for (const job of closing) await notifyApplicantsJobClosed(job, CLOSED_REASON.MANUAL);

  await createAuditLog({
    userId, action: 'DELETE', entity: 'Company', entityId: company.id,
    before: company, ipAddress,
  });
};

module.exports = { getMyProfile, getById, list, update, remove };
