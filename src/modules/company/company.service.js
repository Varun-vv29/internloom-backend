const prisma = require('../../config/database');
const ApiError = require('../../utils/ApiError');
const { createAuditLog } = require('../../middleware/auditLog');

const getMyProfile = async (userId) => {
  const company = await prisma.company.findUnique({
    where: { userId },
    include: { jobs: { select: { id: true, title: true, status: true, createdAt: true } } },
  });
  if (!company) throw ApiError.notFound('Company profile not found');
  return company;
};

const getById = async (companyId) => {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    include: { jobs: { where: { status: 'ACTIVE' }, select: { id: true, title: true, status: true, location: true, stipend: true } } },
  });
  if (!company) throw ApiError.notFound('Company not found');
  return company;
};

const list = async ({ page = 1, limit = 20, industry, location, size }) => {
  const skip = (page - 1) * limit;
  const where = {};
  if (industry) where.industry = { contains: industry };
  if (location) where.location = { contains: location };
  if (size) where.size = size;

  const [companies, total] = await Promise.all([
    prisma.company.findMany({ where, skip, take: parseInt(limit), orderBy: { createdAt: 'desc' } }),
    prisma.company.count({ where }),
  ]);

  return { companies, total, page, limit };
};

const update = async (userId, data, ipAddress) => {
  const company = await prisma.company.findUnique({ where: { userId } });
  if (!company) throw ApiError.notFound('Company profile not found');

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
  if (!company) throw ApiError.notFound('Company profile not found');

  await createAuditLog({
    userId, action: 'DELETE', entity: 'Company', entityId: company.id,
    before: company, ipAddress,
  });

  await prisma.user.delete({ where: { id: userId } });
};

module.exports = { getMyProfile, getById, list, update, remove };
