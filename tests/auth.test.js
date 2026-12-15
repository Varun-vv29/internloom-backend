const request = require('supertest');
const { app, prisma, setupTestData, loginAs } = require('./setup');

describe('Auth Module', () => {
  beforeAll(async () => {
    await setupTestData();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('POST /api/auth/register', () => {
    it('should register a new student successfully', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'newstudent@test.com', password: 'Password123', role: 'STUDENT', name: 'New Student' });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe('newstudent@test.com');
      expect(res.body.data.user.role).toBe('STUDENT');
      expect(res.body.data.otp).toBeDefined();
      expect(res.body.data.user.isVerified).toBe(false);
    });

    it('should register a new company successfully', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'newcompany@test.com', password: 'Password123', role: 'COMPANY', name: 'New Corp' });

      expect(res.status).toBe(201);
      expect(res.body.data.user.role).toBe('COMPANY');
    });

    it('should reject duplicate email', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'teststudent@test.com', password: 'Password123', role: 'STUDENT', name: 'Dup' });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
    });

    it('should reject weak password', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'weak@test.com', password: '123', role: 'STUDENT', name: 'Weak' });

      expect(res.status).toBe(400);
      expect(res.body.errors).toBeDefined();
    });

    it('should reject invalid role', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'bad@test.com', password: 'Password123', role: 'HACKER', name: 'Bad' });

      expect(res.status).toBe(400);
    });

    it('should reject missing fields', async () => {
      const res = await request(app)
        .post('/api/auth/register')
        .send({ email: 'missing@test.com' });

      expect(res.status).toBe(400);
      expect(res.body.errors.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('POST /api/auth/login', () => {
    it('should login with correct credentials', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'teststudent@test.com', password: 'Password123' });

      expect(res.status).toBe(200);
      expect(res.body.data.accessToken).toBeDefined();
      expect(res.body.data.refreshToken).toBeDefined();
      expect(res.body.data.user.email).toBe('teststudent@test.com');
    });

    it('should reject wrong password', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'teststudent@test.com', password: 'WrongPass123' });

      expect(res.status).toBe(401);
    });

    it('should reject non-existent email', async () => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email: 'ghost@test.com', password: 'Password123' });

      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/auth/verify-otp', () => {
    it('should verify OTP correctly', async () => {
      // Register and get OTP
      const reg = await request(app)
        .post('/api/auth/register')
        .send({ email: 'otptest@test.com', password: 'Password123', role: 'STUDENT', name: 'OTP Test' });

      const otp = reg.body.data.otp;

      const res = await request(app)
        .post('/api/auth/verify-otp')
        .send({ email: 'otptest@test.com', otp });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });

    it('should reject invalid OTP', async () => {
      const res = await request(app)
        .post('/api/auth/verify-otp')
        .send({ email: 'teststudent@test.com', otp: '000000' });

      expect(res.status).toBe(400);
    });
  });

  describe('GET /api/auth/me', () => {
    it('should return authenticated user profile', async () => {
      const { accessToken } = await loginAs(request(app), 'teststudent@test.com');

      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.email).toBe('teststudent@test.com');
      expect(res.body.data.password).toBeUndefined(); // No password leak
    });

    it('should reject unauthenticated request', async () => {
      const res = await request(app).get('/api/auth/me');
      expect(res.status).toBe(401);
    });

    it('should reject invalid token', async () => {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Authorization', 'Bearer invalidtoken123');

      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/auth/refresh-token', () => {
    it('should refresh access token', async () => {
      const { refreshToken } = await loginAs(request(app), 'teststudent@test.com');

      const res = await request(app)
        .post('/api/auth/refresh-token')
        .send({ refreshToken });

      expect(res.status).toBe(200);
      expect(res.body.data.accessToken).toBeDefined();
      expect(res.body.data.refreshToken).toBeDefined();
    });
  });

  describe('POST /api/auth/logout', () => {
    it('should logout successfully', async () => {
      const { accessToken } = await loginAs(request(app), 'teststudent@test.com');

      const res = await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(res.status).toBe(200);
    });
  });

  describe('Auth hardening', () => {
    const register = (email) => request(app)
      .post('/api/auth/register')
      .send({ email, password: 'Password123', role: 'STUDENT', name: 'Otp Person' });

    it('resend-otp issues a new code and the old code stops working', async () => {
      const first = await register('resend@test.com');
      const oldOtp = first.body.data.otp;

      const res = await request(app).post('/api/auth/resend-otp').send({ email: 'resend@test.com' });
      expect(res.status).toBe(200);
      expect(res.body.data.otp).toMatch(/^\d{6}$/);

      if (res.body.data.otp !== oldOtp) {
        const stale = await request(app).post('/api/auth/verify-otp').send({ email: 'resend@test.com', otp: oldOtp });
        expect(stale.status).toBe(400);
      }
      const ok = await request(app).post('/api/auth/verify-otp').send({ email: 'resend@test.com', otp: res.body.data.otp });
      expect(ok.status).toBe(200);
    });

    it('resend-otp refuses an already verified user', async () => {
      const res = await request(app).post('/api/auth/resend-otp').send({ email: 'teststudent@test.com' });
      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Email is already verified');
    });

    it('locks the OTP after 5 wrong attempts', async () => {
      const reg = await register('bruteforce@test.com');
      const otp = reg.body.data.otp;
      const wrong = otp === '000000' ? '111111' : '000000';
      for (let i = 0; i < 5; i += 1) {
        await request(app).post('/api/auth/verify-otp').send({ email: 'bruteforce@test.com', otp: wrong });
      }
      const res = await request(app).post('/api/auth/verify-otp').send({ email: 'bruteforce@test.com', otp });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/request a new one/);
    });

    it('/auth/me returns parsed skills and preferences', async () => {
      const { accessToken } = await loginAs(request(app), 'teststudent@test.com');
      const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${accessToken}`);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data.student.skills)).toBe(true);
      expect(typeof res.body.data.student.preferences).toBe('object');
    });

    it('rejects login for a soft-deleted user', async () => {
      await register('gone@test.com');
      await prisma.user.update({ where: { email: 'gone@test.com' }, data: { deletedAt: new Date() } });
      const res = await request(app).post('/api/auth/login').send({ email: 'gone@test.com', password: 'Password123' });
      expect(res.status).toBe(401);
    });
  });
});
