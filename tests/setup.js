const app = require('../src/app');
const prisma = require('../src/config/database');
const bcrypt = require('bcrypt');

/**
 * Test setup utilities — shared across all test files.
 */

const testUsers = {
  student: { email: 'teststudent@test.com', password: 'Password123', role: 'STUDENT', name: 'Test Student' },
  company: { email: 'testcompany@test.com', password: 'Password123', role: 'COMPANY', name: 'Test Corp' },
};

/**
 * Seed a minimal test database and return tokens.
 */
const setupTestData = async () => {
  // Clear all tables
  await prisma.auditLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.application.deleteMany();
  await prisma.job.deleteMany();
  await prisma.student.deleteMany();
  await prisma.company.deleteMany();
  await prisma.user.deleteMany();

  const hashedPassword = await bcrypt.hash('Password123', 12);

  // Create student user + profile
  const studentUser = await prisma.user.create({
    data: { email: 'teststudent@test.com', password: hashedPassword, role: 'STUDENT', isVerified: true },
  });
  const student = await prisma.student.create({
    data: {
      userId: studentUser.id, name: 'Test Student', college: 'Test University',
      branch: 'CS', graduationYear: 2026, cgpa: 8.0,
      skills: JSON.stringify(['Python', 'React', 'Node.js']),
      location: 'Bangalore',
      preferences: JSON.stringify({ preferredLocations: ['Bangalore'], minStipend: 10000, remoteOnly: false }),
    },
  });

  // Create company user + profile
  const companyUser = await prisma.user.create({
    data: { email: 'testcompany@test.com', password: hashedPassword, role: 'COMPANY', isVerified: true },
  });
  const company = await prisma.company.create({
    data: {
      userId: companyUser.id, name: 'Test Corp', industry: 'Technology',
      location: 'Bangalore', size: 'STARTUP',
    },
  });

  // Create jobs in different states
  const activeJob = await prisma.job.create({
    data: {
      companyId: company.id, title: 'Active Job', description: 'Test active job description here.',
      skillsRequired: JSON.stringify(['Python', 'React']),
      experienceLevel: 'INTERN', location: 'Bangalore', stipend: 20000,
      deadline: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      maxApplicants: 5, status: 'ACTIVE',
    },
  });

  const draftJob = await prisma.job.create({
    data: {
      companyId: company.id, title: 'Draft Job', description: 'Test draft job description here.',
      skillsRequired: JSON.stringify(['Java']),
      status: 'DRAFT',
    },
  });

  return { studentUser, student, companyUser, company, activeJob, draftJob };
};

/**
 * Login and get tokens.
 */
const loginAs = async (request, email, password = 'Password123') => {
  const res = await request.post('/api/auth/login')
    .send({ email, password });
  return res.body.data;
};

/**
 * Register through the API and verify the email with the returned OTP,
 * the way a real client does before it can sign in.
 */
const registerVerified = async (request, { email, password = 'Password123', role, name }) => {
  const reg = await request.post('/api/auth/register').send({ email, password, role, name });
  await request.post('/api/auth/verify-otp').send({ email, otp: reg.body.data.otp });
  return reg;
};

module.exports = { app, prisma, testUsers, setupTestData, loginAs, registerVerified };
