const prisma = require('../../config/database');
const ApiError = require('../../utils/ApiError');
const { ROLES, NOTIFICATION_TYPES } = require('../../utils/constants');
const { createAuditLog } = require('../../middleware/auditLog');

/**
 * Compute profile completeness score (0–100).
 * Weighted fields: name (10), college (10), branch (10), graduationYear (10),
 * cgpa (10), skills (20), resumeUrl (10), bio (10), location (10).
 */
const computeCompleteness = (student) => {
  let score = 0;
  if (student.name) score += 10;
  if (student.college) score += 10;
  if (student.branch) score += 10;
  if (student.graduationYear) score += 10;
  if (student.cgpa !== null && student.cgpa !== undefined) score += 10;
  const skills = typeof student.skills === 'string' ? JSON.parse(student.skills) : student.skills;
  if (Array.isArray(skills) && skills.length > 0) score += 20;
  if (student.resumeUrl) score += 10;
  if (student.bio) score += 10;
  if (student.location) score += 10;
  return score;
};

/**
 * Get authenticated student's own profile.
 */
const getMyProfile = async (userId) => {
  const student = await prisma.student.findUnique({
    where: { userId },
    include: { user: true }
  });

  if (!student || student.user?.deletedAt) throw ApiError.notFound('Student profile not found');

  return {
    ...student,
    skills: JSON.parse(student.skills),
    preferences: JSON.parse(student.preferences),
    profileCompleteness: computeCompleteness(student),
  };
};

/**
 * Get any student profile by ID (for companies viewing applicants).
 */
const getById = async (studentId, viewer) => {
  const student = await prisma.student.findUnique({
    where: { id: studentId },
  });

  if (!student || student.deletedAt) throw ApiError.notFound('Student profile not found');
  if (viewer?.role === ROLES.STUDENT && student.userId !== viewer.id) {
    throw ApiError.forbidden('Students can only view their own profile');
  }

  return {
    ...student,
    skills: JSON.parse(student.skills),
    preferences: JSON.parse(student.preferences),
    profileCompleteness: computeCompleteness(student),
  };
};

/**
 * List all students with filtering, pagination, and skill matching.
 */
const list = async ({ page = 1, limit = 20, skills, location, minCgpa, college, branch }) => {
  const skip = (page - 1) * limit;
  const where = { deletedAt: null };

  if (location) where.location = { contains: location };
  if (college) where.college = { contains: college };
  if (branch) where.branch = { contains: branch };
  if (minCgpa !== undefined) where.cgpa = { gte: minCgpa };

  const shape = (s) => ({
    ...s,
    skills: JSON.parse(s.skills),
    preferences: JSON.parse(s.preferences),
    profileCompleteness: computeCompleteness(s),
  });

  if (!skills) {
    const [students, total] = await Promise.all([
      prisma.student.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' } }),
      prisma.student.count({ where }),
    ]);
    return { students: students.map(shape), total, page, limit };
  }

  // Skills live in a JSON string column (SQLite has no JSON array queries), so filter
  // the whole candidate set first, then paginate — keeps total and pages correct.
  const requiredSkills = skills.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const all = (await prisma.student.findMany({ where, orderBy: { createdAt: 'desc' } })).map(shape);
  const matched = all.filter((student) => {
    const studentSkills = student.skills.map((s) => s.toLowerCase().trim());
    return requiredSkills.every((skill) => studentSkills.includes(skill));
  });
  return { students: matched.slice(skip, skip + limit), total: matched.length, page, limit };
};

/**
 * Update student profile.
 */
const update = async (userId, data, ipAddress) => {
  const student = await prisma.student.findUnique({ where: { userId } });
  if (!student) throw ApiError.notFound('Student profile not found');

  const before = { ...student };

  // Serialize JSON fields
  const updateData = { ...data };
  if (data.skills) updateData.skills = JSON.stringify(data.skills);
  if (data.preferences) updateData.preferences = JSON.stringify(data.preferences);

  const updated = await prisma.student.update({
    where: { userId },
    data: updateData,
  });

  // Audit log
  await createAuditLog({
    userId,
    action: 'UPDATE',
    entity: 'Student',
    entityId: student.id,
    before,
    after: updated,
    ipAddress,
  });

  return {
    ...updated,
    skills: JSON.parse(updated.skills),
    preferences: JSON.parse(updated.preferences),
    profileCompleteness: computeCompleteness(updated),
  };
};

/**
 * Delete student profile (and cascade user).
 */
const remove = async (userId, ipAddress) => {
  const student = await prisma.student.findUnique({ where: { userId } });
  if (!student || student.deletedAt) throw ApiError.notFound('Student profile not found');

  // Loaded here to keep the module graph acyclic (matching → student).
  const { releaseApplication, OPEN_STATUSES } = require('../application/application.service');

  // One transaction: withdraw every open application (freeing seats and reopening
  // capacity-closed roles), then soft-delete the account and profile.
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    const open = await tx.application.findMany({
      where: { studentId: student.id, status: { in: OPEN_STATUSES } },
    });
    for (const application of open) await releaseApplication(tx, application);
    await tx.student.update({ where: { id: student.id }, data: { deletedAt: now } });
    await tx.user.update({ where: { id: userId }, data: { deletedAt: now, refreshToken: null } });
  });

  await createAuditLog({
    userId,
    action: 'DELETE',
    entity: 'Student',
    entityId: student.id,
    before: student,
    ipAddress,
  });
};

/**
 * Scheduled job to check and notify students with incomplete profiles.
 * Dispatches PROFILE_REMINDER notifications if score < 80.
 * To avoid spam, limits reminders to at most once per 24 hours per user.
 */
const checkAndNotifyIncompleteProfiles = async () => {
  const students = await prisma.student.findMany({ where: { deletedAt: null } });
  
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

  for (const student of students) {
    const score = computeCompleteness(student);
    if (score < 80) {
      // Check for a recent reminder notification
      const recentNotification = await prisma.notification.findFirst({
        where: {
          userId: student.userId,
          type: NOTIFICATION_TYPES.PROFILE_REMINDER,
          createdAt: {
            gte: twentyFourHoursAgo,
          },
        },
      });

      if (!recentNotification) {
        await prisma.notification.create({
          data: {
            userId: student.userId,
            type: NOTIFICATION_TYPES.PROFILE_REMINDER,
            title: 'Complete Your Profile',
            message: `Your profile score is ${score}%. Complete it to get better matches!`,
            metadata: JSON.stringify({ score }),
          },
        });
      }
    }
  }
};

module.exports = { getMyProfile, getById, list, update, remove, computeCompleteness, checkAndNotifyIncompleteProfiles };
