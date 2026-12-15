const request = require('supertest');
const bcrypt = require('bcrypt');
const { app, prisma, setupTestData, loginAs } = require('./setup');

describe('Soft-delete consistency and privacy', () => {
  let data;
  let studentToken;
  let companyToken;
  let other;

  const auth = (req, token) => req.set('Authorization', `Bearer ${token}`);

  const makeUser = async (email, role, profile) => {
    const password = await bcrypt.hash('Password123', 4);
    const user = await prisma.user.create({ data: { email, password, role, isVerified: true } });
    const model = role === 'STUDENT' ? prisma.student : prisma.company;
    const created = await model.create({ data: { userId: user.id, ...profile } });
    return { user, profile: created };
  };

  beforeAll(async () => {
    data = await setupTestData();
    other = await makeUser('other@test.com', 'STUDENT', {
      name: 'Other Student', skills: JSON.stringify(['Python', 'Go']),
    });
    await makeUser('third@test.com', 'STUDENT', { name: 'Third Student', skills: JSON.stringify(['python']) });
    studentToken = (await loginAs(request(app), 'teststudent@test.com')).accessToken;
    companyToken = (await loginAs(request(app), 'testcompany@test.com')).accessToken;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('forbids students from listing students', async () => {
    const res = await auth(request(app).get('/api/students'), studentToken);
    expect(res.status).toBe(403);
  });

  it('lets companies list students', async () => {
    const res = await auth(request(app).get('/api/students'), companyToken);
    expect(res.status).toBe(200);
  });

  it("forbids a student from reading another student's profile", async () => {
    const res = await auth(request(app).get(`/api/students/${other.profile.id}`), studentToken);
    expect(res.status).toBe(403);
  });

  it('lets a student read their own profile by id', async () => {
    const res = await auth(request(app).get(`/api/students/${data.student.id}`), studentToken);
    expect(res.status).toBe(200);
  });

  it('counts every skill match in meta.total, not just the current page', async () => {
    const res = await auth(request(app).get('/api/students?skills=python&limit=1'), companyToken);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.meta.total).toBe(3);
  });

  it('soft-deletes a company: user kept with deletedAt, login refused, hidden from lists', async () => {
    const gone = await makeUser('gonecorp@test.com', 'COMPANY', { name: 'Gone Corp' });
    const token = (await loginAs(request(app), 'gonecorp@test.com')).accessToken;

    const del = await auth(request(app).delete('/api/companies/me'), token);
    expect(del.status).toBe(200);

    const user = await prisma.user.findUnique({ where: { id: gone.user.id } });
    expect(user).not.toBeNull();
    expect(user.deletedAt).not.toBeNull();

    const login = await request(app).post('/api/auth/login').send({ email: 'gonecorp@test.com', password: 'Password123' });
    expect(login.status).toBe(401);

    const list = await auth(request(app).get('/api/companies?limit=100'), studentToken);
    expect(list.body.data.map((c) => c.id)).not.toContain(gone.profile.id);

    const byId = await auth(request(app).get(`/api/companies/${gone.profile.id}`), studentToken);
    expect(byId.status).toBe(404);
  });

  it('leaves soft-deleted students out of candidate matches', async () => {
    const ghost = await makeUser('ghost@test.com', 'STUDENT', { name: 'Ghost Student', deletedAt: new Date() });
    const res = await auth(request(app).get(`/api/matching/candidates/${data.activeJob.id}?limit=100`), companyToken);
    expect(res.status).toBe(200);
    expect(res.body.data.map((m) => m.student.id)).not.toContain(ghost.profile.id);
  });

  it('leaves soft-deleted students out of the student list', async () => {
    const res = await auth(request(app).get('/api/students?limit=100'), companyToken);
    expect(res.body.data.map((s) => s.name)).not.toContain('Ghost Student');
  });

  it('stops accepting a deleted account\'s access token', async () => {
    await makeUser('leaver@test.com', 'STUDENT', { name: 'Leaver' });
    const token = (await loginAs(request(app), 'leaver@test.com')).accessToken;
    const del = await auth(request(app).delete('/api/students/me'), token);
    expect(del.status).toBe(200);

    const me = await auth(request(app).get('/api/auth/me'), token);
    expect(me.status).toBe(401);
  });
});

describe('Role-aware dashboard', () => {
  let data;
  let studentToken;
  let companyToken;

  beforeAll(async () => {
    data = await setupTestData();
    studentToken = (await loginAs(request(app), 'teststudent@test.com')).accessToken;
    companyToken = (await loginAs(request(app), 'testcompany@test.com')).accessToken;
    await request(app)
      .post(`/api/applications/jobs/${data.activeJob.id}/apply`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({});
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('gives a student their own figures and no platform-wide applicant names', async () => {
    const res = await request(app).get('/api/dashboard/stats').set('Authorization', `Bearer ${studentToken}`);
    expect(res.status).toBe(200);
    const { me, recentApplications, overview } = res.body.data;
    expect(typeof overview.totalJobs).toBe('number');
    expect(recentApplications).toBeUndefined();
    expect(me.applications.total).toBe(1);
    expect(me.applications.byStatus.SUBMITTED).toBe(1);
    expect(typeof me.profileCompleteness).toBe('number');
    expect(typeof me.strongMatches).toBe('number');
    expect(typeof me.unreadNotifications).toBe('number');
  });

  it("gives a company only its own jobs' applications", async () => {
    const res = await request(app).get('/api/dashboard/stats').set('Authorization', `Bearer ${companyToken}`);
    expect(res.status).toBe(200);
    const { me } = res.body.data;
    expect(me.jobs.ACTIVE).toBeGreaterThanOrEqual(1);
    expect(me.jobs.DRAFT).toBeGreaterThanOrEqual(1);
    expect(me.applications.total).toBe(1);
    expect(me.recentApplications).toHaveLength(1);
    expect(me.recentApplications[0].job.title).toBe('Active Job');
  });
});

