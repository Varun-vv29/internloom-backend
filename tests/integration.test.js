const request = require('supertest');
const { app, prisma, setupTestData, loginAs } = require('./setup');

describe('Job Lifecycle & Applications', () => {
  let testData;
  let companyToken, studentToken;

  beforeAll(async () => {
    testData = await setupTestData();
    const companyLogin = await loginAs(request(app), 'testcompany@test.com');
    companyToken = companyLogin.accessToken;
    const studentLogin = await loginAs(request(app), 'teststudent@test.com');
    studentToken = studentLogin.accessToken;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  // ─── Job CRUD ─────────────────────────────────────────────────────────
  describe('Job CRUD', () => {
    it('should create a job in DRAFT status', async () => {
      const res = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${companyToken}`)
        .send({
          title: 'New Test Job',
          description: 'A test job description that is long enough.',
          skillsRequired: ['Python', 'SQL'],
          experienceLevel: 'INTERN',
          location: 'Delhi',
          stipend: 15000,
        });

      expect(res.status).toBe(201);
      expect(res.body.data.status).toBe('DRAFT');
      expect(res.body.data.skillsRequired).toEqual(['Python', 'SQL']);
    });

    it('should prevent students from creating jobs', async () => {
      const res = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          title: 'Student Job', description: 'Should not work at all.',
          skillsRequired: ['Python'],
        });

      expect(res.status).toBe(403);
    });

    it('should list only active jobs by default', async () => {
      const res = await request(app)
        .get('/api/jobs')
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(200);
      res.body.data.forEach((job) => expect(job.status).toBe('ACTIVE'));
    });
  });

  // ─── Job State Machine ────────────────────────────────────────────────
  describe('Job State Machine', () => {
    it('should allow DRAFT → ACTIVE', async () => {
      const res = await request(app)
        .patch(`/api/jobs/${testData.draftJob.id}/status`)
        .set('Authorization', `Bearer ${companyToken}`)
        .send({ status: 'ACTIVE' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('ACTIVE');
    });

    it('should BLOCK DRAFT → CLOSED', async () => {
      // Create a new draft job for this test
      const createRes = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${companyToken}`)
        .send({
          title: 'Block Test Job', description: 'This should stay draft for testing.',
          skillsRequired: ['Rust'],
        });

      const res = await request(app)
        .patch(`/api/jobs/${createRes.body.data.id}/status`)
        .set('Authorization', `Bearer ${companyToken}`)
        .send({ status: 'CLOSED' });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Invalid status transition');
    });

    it('should BLOCK CLOSED → ACTIVE', async () => {
      // First transition to active then closed
      const createRes = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${companyToken}`)
        .send({
          title: 'Close Test', description: 'Will be closed for testing purposes.',
          skillsRequired: ['Go'], status: 'ACTIVE',
        });

      await request(app)
        .patch(`/api/jobs/${createRes.body.data.id}/status`)
        .set('Authorization', `Bearer ${companyToken}`)
        .send({ status: 'CLOSED' });

      const res = await request(app)
        .patch(`/api/jobs/${createRes.body.data.id}/status`)
        .set('Authorization', `Bearer ${companyToken}`)
        .send({ status: 'ACTIVE' });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('Invalid status transition');
    });

    it('should prevent other companies from modifying jobs', async () => {
      // Register another company
      await request(app).post('/api/auth/register')
        .send({ email: 'other@company.com', password: 'Password123', role: 'COMPANY', name: 'Other' });
      const otherLogin = await loginAs(request(app), 'other@company.com');

      const res = await request(app)
        .patch(`/api/jobs/${testData.activeJob.id}/status`)
        .set('Authorization', `Bearer ${otherLogin.accessToken}`)
        .send({ status: 'CLOSED' });

      expect(res.status).toBe(403);
    });
  });

  // ─── Applications ─────────────────────────────────────────────────────
  describe('Applications', () => {
    let applicationId;

    it('should apply to an active job', async () => {
      const res = await request(app)
        .post(`/api/applications/jobs/${testData.activeJob.id}/apply`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ coverLetter: 'I am interested!' });

      expect(res.status).toBe(201);
      expect(res.body.data.status).toBe('SUBMITTED');
      applicationId = res.body.data.id;
    });

    it('should prevent duplicate applications', async () => {
      const res = await request(app)
        .post(`/api/applications/jobs/${testData.activeJob.id}/apply`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({});

      expect(res.status).toBe(409);
      expect(res.body.message).toContain('already applied');
    });

    it('should prevent applying to draft jobs', async () => {
      // Create a new draft job
      const createRes = await request(app)
        .post('/api/jobs')
        .set('Authorization', `Bearer ${companyToken}`)
        .send({
          title: 'Draft Only', description: 'Draft job for testing application rejection.',
          skillsRequired: ['C++'],
        });

      const res = await request(app)
        .post(`/api/applications/jobs/${createRes.body.data.id}/apply`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('draft');
    });

    it('should allow company to update application status', async () => {
      const res = await request(app)
        .patch(`/api/applications/${applicationId}/status`)
        .set('Authorization', `Bearer ${companyToken}`)
        .send({ status: 'UNDER_REVIEW' });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('UNDER_REVIEW');
    });

    it('should enforce application state transitions', async () => {
      // Try to go from UNDER_REVIEW back to SUBMITTED (invalid)
      const res = await request(app)
        .patch(`/api/applications/${applicationId}/status`)
        .set('Authorization', `Bearer ${companyToken}`)
        .send({ status: 'SUBMITTED' });
      // SUBMITTED is correctly rejected by Joi validator (not an allowed transition value)
      expect(res.status).toBe(400);
    });

    it('should allow student to withdraw', async () => {
      const res = await request(app)
        .patch(`/api/applications/${applicationId}/withdraw`)
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('WITHDRAWN');
    });

    it('should prevent double withdrawal', async () => {
      const res = await request(app)
        .patch(`/api/applications/${applicationId}/withdraw`)
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(400);
    });

    it('should list student applications', async () => {
      const res = await request(app)
        .get('/api/applications/my-applications')
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
    });

    it('should support bulk status updates', async () => {
      // Create new student and apply
      await request(app).post('/api/auth/register')
        .send({ email: 'bulk@test.com', password: 'Password123', role: 'STUDENT', name: 'Bulk' });
      const bulkLogin = await loginAs(request(app), 'bulk@test.com');

      // Update student profile with skills
      await request(app)
        .put('/api/students/me')
        .set('Authorization', `Bearer ${bulkLogin.accessToken}`)
        .send({ skills: ['Python'], location: 'Delhi' });

      const applyRes = await request(app)
        .post(`/api/applications/jobs/${testData.activeJob.id}/apply`)
        .set('Authorization', `Bearer ${bulkLogin.accessToken}`)
        .send({});

      const res = await request(app)
        .patch('/api/applications/bulk/status')
        .set('Authorization', `Bearer ${companyToken}`)
        .send({
          applicationIds: [applyRes.body.data.id],
          status: 'UNDER_REVIEW',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.success.length).toBe(1);
    });
  });

  // ─── Matching Engine ──────────────────────────────────────────────────
  describe('Matching Engine', () => {
    it('should return matched jobs for student with scores', async () => {
      const res = await request(app)
        .get('/api/matching/jobs')
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.data[0].matchScore).toBeDefined();
      expect(res.body.data[0].scoreBreakdown).toBeDefined();
      expect(res.body.data[0].scoreBreakdown.skills).toBeDefined();
    });

    it('should return matched candidates for company', async () => {
      const res = await request(app)
        .get(`/api/matching/candidates/${testData.activeJob.id}`)
        .set('Authorization', `Bearer ${companyToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThan(0);
      expect(res.body.data[0].matchScore).toBeDefined();
    });

    it('should order results by score descending', async () => {
      const res = await request(app)
        .get('/api/matching/jobs')
        .set('Authorization', `Bearer ${studentToken}`);

      const scores = res.body.data.map((m) => m.matchScore);
      for (let i = 1; i < scores.length; i++) {
        expect(scores[i - 1]).toBeGreaterThanOrEqual(scores[i]);
      }
    });
  });

  // ─── Notifications ────────────────────────────────────────────────────
  describe('Notifications', () => {
    it('should list notifications', async () => {
      const res = await request(app)
        .get('/api/notifications')
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(200);
    });

    it('should mark all as read', async () => {
      const res = await request(app)
        .patch('/api/notifications/read-all')
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(200);
    });
  });

  // ─── Dashboard ────────────────────────────────────────────────────────
  describe('Dashboard', () => {
    it('should return aggregate statistics', async () => {
      const res = await request(app)
        .get('/api/dashboard/stats')
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.overview).toBeDefined();
      expect(res.body.data.jobs).toBeDefined();
      expect(res.body.data.applications).toBeDefined();
    });
  });

  // ─── 404 Handling ─────────────────────────────────────────────────────
  describe('Error Handling', () => {
    it('should return 404 for unknown routes', async () => {
      const res = await request(app).get('/api/does-not-exist');
      expect(res.status).toBe(404);
    });

    it('should return 401 for unauthenticated requests', async () => {
      const res = await request(app).get('/api/students/me');
      expect(res.status).toBe(401);
    });
  });
});
