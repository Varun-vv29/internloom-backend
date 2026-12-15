const request = require('supertest');
const bcrypt = require('bcrypt');
const { app, prisma, setupTestData, loginAs } = require('./setup');

const DAY = 24 * 60 * 60 * 1000;

describe('Fixes from the independent review', () => {
  let data;
  let studentToken;
  let companyToken;
  let otherCompanyToken;

  const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);
  const makeUser = async (email, role, profile, extra = {}) => {
    const password = await bcrypt.hash('Password123', 4);
    const user = await prisma.user.create({ data: { email, password, role, isVerified: true, ...extra } });
    const model = role === 'STUDENT' ? prisma.student : prisma.company;
    return { user, profile: await model.create({ data: { userId: user.id, ...profile } }) };
  };
  const makeJob = (overrides = {}) => prisma.job.create({
    data: {
      companyId: data.company.id, title: 'Review Job', description: 'Review job description.',
      skillsRequired: JSON.stringify(['Python']), status: 'ACTIVE',
      deadline: new Date(Date.now() + 10 * DAY), ...overrides,
    },
  });
  const apply = (token, jobId) => auth(request(app).post(`/api/applications/jobs/${jobId}/apply`), token).send({});

  beforeAll(async () => {
    data = await setupTestData();
    await makeUser('othercorp@test.com', 'COMPANY', { name: 'Other Corp' });
    studentToken = (await loginAs(request(app), 'teststudent@test.com')).accessToken;
    companyToken = (await loginAs(request(app), 'testcompany@test.com')).accessToken;
    otherCompanyToken = (await loginAs(request(app), 'othercorp@test.com')).accessToken;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('I1: OTP lockout under parallel guesses', () => {
    it('checks at most 5 guesses against one code even when they arrive together', async () => {
      const reg = await request(app).post('/api/auth/register')
        .send({ email: 'race@test.com', password: 'Password123', role: 'STUDENT', name: 'Race' });
      const otp = reg.body.data.otp;
      const wrong = Array.from({ length: 20 }, (_, i) => String((Number(otp) + i + 1) % 900000 + 100000));
      const results = await Promise.all(wrong.map((w) => request(app).post('/api/auth/verify-otp').send({ email: 'race@test.com', otp: w })));

      expect(results.every((r) => r.status === 400)).toBe(true);
      // Every reply that compared a guess with the live code says "Invalid OTP…".
      const checked = results.filter((r) => /^Invalid OTP/.test(r.body.message)).length;
      expect(checked).toBeLessThanOrEqual(5);
      const user = await prisma.user.findUnique({ where: { email: 'race@test.com' } });
      expect(user.otpAttempts).toBeLessThanOrEqual(5);
      expect(user.otpCode).toBeNull();
    });
  });

  describe('I1b: a correct code cannot slip in after the lockout', () => {
    it('rejects the right code once the attempt budget is spent, even if the code was read before it was cleared', async () => {
      const reg = await request(app).post('/api/auth/register')
        .send({ email: 'stale@test.com', password: 'Password123', role: 'STUDENT', name: 'Stale' });
      // The window a parallel batch exploits: budget used up, code not yet cleared.
      await prisma.user.update({ where: { email: 'stale@test.com' }, data: { otpAttempts: 5 } });
      const res = await request(app).post('/api/auth/verify-otp').send({ email: 'stale@test.com', otp: reg.body.data.otp });
      expect(res.status).toBe(400);
      const user = await prisma.user.findUnique({ where: { email: 'stale@test.com' } });
      expect(user.isVerified).toBe(false);
    });

    it('checks at most 5 codes per issued code when the right one is in a parallel batch', async () => {
      const reg = await request(app).post('/api/auth/register')
        .send({ email: 'batch@test.com', password: 'Password123', role: 'STUDENT', name: 'Batch' });
      const otp = reg.body.data.otp;
      const wrong = Array.from({ length: 16 }, (_, i) => String((Number(otp) + i + 1) % 900000 + 100000));
      const results = await Promise.all([...wrong, otp].map((code) => request(app).post('/api/auth/verify-otp').send({ email: 'batch@test.com', otp: code })));
      const checked = results.filter((r) => r.status === 200 || /^Invalid OTP/.test(r.body.message)).length;
      expect(checked).toBeLessThanOrEqual(5);
    });
  });

  describe('I2: drafts are private to their company', () => {
    it('rejects status=DRAFT on the public job list', async () => {
      const res = await auth(request(app).get('/api/jobs?status=DRAFT'), studentToken);
      expect(res.status).toBe(400);
    });

    it('hides a draft from students and other companies, shows it to its owner', async () => {
      const id = data.draftJob.id;
      expect((await auth(request(app).get(`/api/jobs/${id}`), studentToken)).status).toBe(404);
      expect((await auth(request(app).get(`/api/jobs/${id}`), otherCompanyToken)).status).toBe(404);
      expect((await auth(request(app).get(`/api/jobs/${id}`), companyToken)).status).toBe(200);
    });
  });

  describe('I3: email verification is enforced', () => {
    it('refuses sign-in until the email is verified, with a code the client can act on', async () => {
      await request(app).post('/api/auth/register')
        .send({ email: 'unverified@test.com', password: 'Password123', role: 'STUDENT', name: 'Unverified' });
      const res = await request(app).post('/api/auth/login').send({ email: 'unverified@test.com', password: 'Password123' });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('EMAIL_NOT_VERIFIED');
      expect(res.body.data).toBeUndefined();
    });
  });

  describe('I4: bulk mark-as-read', () => {
    it('marks several notifications as read', async () => {
      const notes = await Promise.all([1, 2].map((i) => prisma.notification.create({
        data: { userId: data.studentUser.id, type: 'NEW_MATCH', title: `N${i}`, message: 'm' },
      })));
      const res = await auth(request(app).patch('/api/notifications/bulk/read'), studentToken)
        .send({ notificationIds: notes.map((n) => n.id) });
      expect(res.status).toBe(200);
      expect(res.body.data.updated).toBe(2);
    });
  });

  describe('I5: deleting a student releases their applications', () => {
    it('withdraws open applications and reopens a capacity-closed job', async () => {
      await makeUser('leaving@test.com', 'STUDENT', { name: 'Leaving Student' });
      const token = (await loginAs(request(app), 'leaving@test.com')).accessToken;
      const job = await makeJob({ maxApplicants: 1 });
      const applied = await apply(token, job.id);
      expect(applied.status).toBe(201);

      const del = await auth(request(app).delete('/api/students/me'), token);
      expect(del.status).toBe(200);

      const app1 = await prisma.application.findUnique({ where: { id: applied.body.data.id } });
      expect(app1.status).toBe('WITHDRAWN');
      const after = await prisma.job.findUnique({ where: { id: job.id } });
      expect(after.status).toBe('ACTIVE');
      expect(after.currentApplicants).toBe(0);
    });
  });

  describe('I6: withdraw racing a company decision', () => {
    it('lets exactly one of reject and withdraw win, and keeps the seat count consistent', async () => {
      for (let round = 0; round < 3; round += 1) {
        const job = await makeJob({ maxApplicants: 5 });
        const applied = await apply(studentToken, job.id);
        const id = applied.body.data.id;
        const [reject, withdraw] = await Promise.all([
          auth(request(app).patch(`/api/applications/${id}/status`), companyToken).send({ status: 'REJECTED' }),
          auth(request(app).patch(`/api/applications/${id}/withdraw`), studentToken),
        ]);
        expect([reject.status, withdraw.status].filter((s) => s === 200)).toHaveLength(1);
        const appNow = await prisma.application.findUnique({ where: { id } });
        const jobNow = await prisma.job.findUnique({ where: { id: job.id } });
        expect(jobNow.currentApplicants).toBe(appNow.status === 'WITHDRAWN' ? 0 : 1);
      }
    });
  });

  describe('Application detail payload', () => {
    it('does not expose owner user ids to either party', async () => {
      const job = await makeJob();
      const applied = await apply(studentToken, job.id);
      const res = await auth(request(app).get(`/api/applications/${applied.body.data.id}`), studentToken);
      expect(res.status).toBe(200);
      expect(res.body.data.job.company.userId).toBeUndefined();
      expect(res.body.data.student.userId).toBeUndefined();
    });
  });

  describe('Public company responses', () => {
    it('do not expose the owning user id', async () => {
      const list = await auth(request(app).get('/api/companies'), studentToken);
      expect(list.body.data[0].userId).toBeUndefined();
      const one = await auth(request(app).get(`/api/companies/${data.company.id}`), studentToken);
      expect(one.body.data.userId).toBeUndefined();
    });
  });

  describe('Concurrency (Review Focus #2)', () => {
    it('gives the last seat to exactly one of several parallel applicants', async () => {
      const others = await Promise.all([1, 2, 3].map((i) => makeUser(`par${i}@test.com`, 'STUDENT', { name: `Par ${i}` })));
      const tokens = await Promise.all(others.map((o) => loginAs(request(app), o.user.email).then((d) => d.accessToken)));
      const job = await makeJob({ maxApplicants: 1 });
      const results = await Promise.all(tokens.map((t) => apply(t, job.id)));
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      const after = await prisma.job.findUnique({ where: { id: job.id } });
      expect(after.currentApplicants).toBe(1);
      expect(after.status).toBe('CLOSED');
    });

    it('never ends with more applicants than places when the cap is lowered during an apply', async () => {
      const job = await makeJob({ maxApplicants: 3, currentApplicants: 1 });
      await Promise.all([
        auth(request(app).put(`/api/jobs/${job.id}`), companyToken).send({ maxApplicants: 1 }),
        apply(studentToken, job.id),
      ]);
      const after = await prisma.job.findUnique({ where: { id: job.id } });
      expect(after.currentApplicants).toBeLessThanOrEqual(after.maxApplicants);
    });
  });

  describe('M2: deleting a company', () => {
    it('notifies applicants of its open roles and hides its jobs', async () => {
      const corp = await makeUser('leavingcorp@test.com', 'COMPANY', { name: 'Leaving Corp' });
      const token = (await loginAs(request(app), 'leavingcorp@test.com')).accessToken;
      const job = await prisma.job.create({
        data: { companyId: corp.profile.id, title: 'Soon Gone', description: 'Soon gone description.', skillsRequired: '["Go"]', status: 'ACTIVE' },
      });
      await apply(studentToken, job.id);

      expect((await auth(request(app).delete('/api/companies/me'), token)).status).toBe(200);

      const notes = await prisma.notification.findMany({ where: { userId: data.studentUser.id, type: 'JOB_CLOSED' } });
      expect(notes.some((n) => JSON.parse(n.metadata).jobId === job.id)).toBe(true);
      expect((await auth(request(app).get(`/api/jobs/${job.id}`), studentToken)).status).toBe(404);
      const closed = await auth(request(app).get('/api/jobs?status=CLOSED&limit=100'), studentToken);
      expect(closed.body.data.map((j) => j.id)).not.toContain(job.id);
    });
  });

  describe('M3: deadlines must be in the future', () => {
    it('rejects editing a deadline into the past', async () => {
      const job = await makeJob();
      const res = await auth(request(app).put(`/api/jobs/${job.id}`), companyToken).send({ deadline: '2020-01-01T00:00:00.000Z' });
      expect(res.status).toBe(400);
    });

    it('refuses to publish a draft whose deadline has passed', async () => {
      const job = await makeJob({ status: 'DRAFT', deadline: new Date(Date.now() - DAY) });
      const res = await auth(request(app).patch(`/api/jobs/${job.id}/status`), companyToken).send({ status: 'ACTIVE' });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/deadline/i);
    });
  });

  describe('M4/M5: ids and enumeration', () => {
    it('answers a malformed id with 400', async () => {
      const res = await auth(request(app).get('/api/jobs/not-a-uuid'), studentToken);
      expect(res.status).toBe(400);
    });

    it('does not reveal whether an email exists on resend-otp', async () => {
      const res = await request(app).post('/api/auth/resend-otp').send({ email: 'nobody-here@test.com' });
      expect(res.status).toBe(200);
      expect(res.body.data.otp).toBeUndefined();
    });

    it('does not reveal whether an email exists on verify-otp', async () => {
      const res = await request(app).post('/api/auth/verify-otp').send({ email: 'nobody-here@test.com', otp: '123456' });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Invalid OTP');
    });
  });
});

describe('Frontend review: API inputs and copy', () => {
  let studentToken;
  let companyToken;
  let data;

  beforeAll(async () => {
    data = await setupTestData();
    studentToken = (await loginAs(request(app), 'teststudent@test.com')).accessToken;
    companyToken = (await loginAs(request(app), 'testcompany@test.com')).accessToken;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('refuses a javascript: resume link', async () => {
    const res = await request(app).put('/api/students/me').set('Authorization', `Bearer ${studentToken}`)
      .send({ resumeUrl: 'javascript:alert(document.domain)' });
    expect(res.status).toBe(400);
    expect(res.body.errors[0].message).toBe('Enter a link that starts with http:// or https://');
  });

  it('refuses a non-http company website', async () => {
    const res = await request(app).put('/api/companies/me').set('Authorization', `Bearer ${companyToken}`)
      .send({ website: 'javascript:alert(1)' });
    expect(res.status).toBe(400);
  });

  it('writes status notifications in plain words', async () => {
    const applied = await request(app).post(`/api/applications/jobs/${data.activeJob.id}/apply`)
      .set('Authorization', `Bearer ${studentToken}`).send({});
    await request(app).patch(`/api/applications/${applied.body.data.id}/status`)
      .set('Authorization', `Bearer ${companyToken}`).send({ status: 'UNDER_REVIEW' });
    const note = await prisma.notification.findFirst({
      where: { userId: data.studentUser.id, type: 'APPLICATION_STATUS' }, orderBy: { createdAt: 'desc' },
    });
    expect(note.message).not.toMatch(/UNDER_REVIEW/);
    expect(note.message).toMatch(/under review/);
  });
});
