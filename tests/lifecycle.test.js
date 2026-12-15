const request = require('supertest');
const bcrypt = require('bcrypt');
const { app, prisma, setupTestData, loginAs } = require('./setup');

const DAY = 24 * 60 * 60 * 1000;

describe('Job lifecycle correctness', () => {
  let data;
  let studentToken;
  let student2Token;
  let companyToken;

  const makeJob = (overrides = {}) => prisma.job.create({
    data: {
      companyId: data.company.id,
      title: 'Lifecycle Job',
      description: 'Lifecycle job description text.',
      skillsRequired: JSON.stringify(['Python']),
      status: 'ACTIVE',
      deadline: new Date(Date.now() + 10 * DAY),
      ...overrides,
    },
  });

  const apply = (token, jobId) => request(app)
    .post(`/api/applications/jobs/${jobId}/apply`)
    .set('Authorization', `Bearer ${token}`)
    .send({ coverLetter: 'Hello' });

  const withdraw = (token, applicationId) => request(app)
    .patch(`/api/applications/${applicationId}/withdraw`)
    .set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    data = await setupTestData();
    const password = await bcrypt.hash('Password123', 4);
    const user2 = await prisma.user.create({
      data: { email: 'student2@test.com', password, role: 'STUDENT', isVerified: true },
    });
    await prisma.student.create({ data: { userId: user2.id, name: 'Second Student' } });

    studentToken = (await loginAs(request(app), 'teststudent@test.com')).accessToken;
    student2Token = (await loginAs(request(app), 'student2@test.com')).accessToken;
    companyToken = (await loginAs(request(app), 'testcompany@test.com')).accessToken;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('closes a job for CAPACITY when the last seat is taken, and the closure persists', async () => {
    const job = await makeJob({ maxApplicants: 1 });
    const first = await apply(studentToken, job.id);
    expect(first.status).toBe(201);

    const second = await apply(student2Token, job.id);
    expect(second.status).toBe(400);

    const after = await prisma.job.findUnique({ where: { id: job.id } });
    expect(after.status).toBe('CLOSED');
    expect(after.closedReason).toBe('CAPACITY');
    expect(after.currentApplicants).toBe(1);
  });

  it('persists a DEADLINE closure when someone applies after the deadline', async () => {
    const job = await makeJob({ deadline: new Date(Date.now() - DAY) });
    const res = await apply(studentToken, job.id);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/expired/);

    const after = await prisma.job.findUnique({ where: { id: job.id } });
    expect(after.status).toBe('CLOSED');
    expect(after.closedReason).toBe('DEADLINE');
  });

  it('keeps a manually closed job closed when an applicant withdraws', async () => {
    const job = await makeJob({ maxApplicants: 2 });
    const applied = await apply(studentToken, job.id);
    const close = await request(app)
      .patch(`/api/jobs/${job.id}/status`)
      .set('Authorization', `Bearer ${companyToken}`)
      .send({ status: 'CLOSED' });
    expect(close.status).toBe(200);

    const res = await withdraw(studentToken, applied.body.data.id);
    expect(res.status).toBe(200);

    const after = await prisma.job.findUnique({ where: { id: job.id } });
    expect(after.status).toBe('CLOSED');
  });

  it('reopens a CAPACITY-closed job when an applicant withdraws', async () => {
    const job = await makeJob({ maxApplicants: 1 });
    const applied = await apply(studentToken, job.id);
    const res = await withdraw(studentToken, applied.body.data.id);
    expect(res.status).toBe(200);

    const after = await prisma.job.findUnique({ where: { id: job.id } });
    expect(after.status).toBe('ACTIVE');
    expect(after.closedReason).toBeNull();
  });

  it('records MANUAL when the company closes a job', async () => {
    const job = await makeJob();
    const res = await request(app)
      .patch(`/api/jobs/${job.id}/status`)
      .set('Authorization', `Bearer ${companyToken}`)
      .send({ status: 'CLOSED' });
    expect(res.status).toBe(200);
    expect(res.body.data.closedReason).toBe('MANUAL');
  });

  it('returns 404 when applying to a soft-deleted job', async () => {
    const job = await makeJob({ deletedAt: new Date() });
    const res = await apply(studentToken, job.id);
    expect(res.status).toBe(404);
  });

  it('hides expired ACTIVE jobs from the public list and closes them in the sweep', async () => {
    const job = await makeJob({ title: 'Expired Listing', deadline: new Date(Date.now() - DAY) });
    const list = await request(app).get('/api/jobs?limit=100').set('Authorization', `Bearer ${studentToken}`);
    expect(list.body.data.map((j) => j.id)).not.toContain(job.id);

    const { closeExpiredJobs } = require('../src/modules/job/job.service');
    const closed = await closeExpiredJobs();
    expect(closed).toBeGreaterThanOrEqual(1);
    const after = await prisma.job.findUnique({ where: { id: job.id } });
    expect(after.status).toBe('CLOSED');
    expect(after.closedReason).toBe('DEADLINE');
  });

  it('refuses to lower maxApplicants below the current applicant count', async () => {
    const job = await makeJob({ maxApplicants: 5, currentApplicants: 3 });
    const res = await request(app)
      .put(`/api/jobs/${job.id}`)
      .set('Authorization', `Bearer ${companyToken}`)
      .send({ maxApplicants: 2 });
    expect(res.status).toBe(400);
  });

  it('notifies active applicants when the company closes a job', async () => {
    const job = await makeJob({ title: 'Closing Soon' });
    await apply(studentToken, job.id);
    const close = await request(app)
      .patch(`/api/jobs/${job.id}/status`)
      .set('Authorization', `Bearer ${companyToken}`)
      .send({ status: 'CLOSED' });
    expect(close.status).toBe(200);

    const notes = await prisma.notification.findMany({
      where: { userId: data.studentUser.id, type: 'JOB_CLOSED' },
    });
    expect(notes.some((n) => JSON.parse(n.metadata).jobId === job.id)).toBe(true);
  });
});
