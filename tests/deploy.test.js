const request = require('supertest');
const prisma = require('../src/config/database');
const { validateEnv } = require('../src/config/env');
const { createMailer } = require('../src/utils/mailer');
const { seedIfEmpty } = require('../prisma/seed');
const { setupTestData } = require('./setup');

const STRONG = 'a'.repeat(40);
const STRONG2 = 'b'.repeat(40);
const prod = (over = {}) => ({
  isProduction: true,
  jwt: { secret: STRONG, refreshSecret: STRONG2 },
  mail: { url: 'smtps://user:pass@smtp.example.com:465' },
  otp: { expose: false },
  ...over,
});

describe('Production configuration', () => {
  it('accepts a complete production config', () => {
    expect(() => validateEnv(prod())).not.toThrow();
  });

  it('rejects the placeholder JWT secret from .env.example', () => {
    expect(() => validateEnv(prod({ jwt: { secret: 'your_jwt_secret_here', refreshSecret: STRONG2 } })))
      .toThrow(/JWT_SECRET/);
  });

  it('rejects JWT secrets shorter than 32 characters', () => {
    expect(() => validateEnv(prod({ jwt: { secret: STRONG, refreshSecret: 'short' } })))
      .toThrow(/JWT_REFRESH_SECRET/);
  });

  it('rejects using the same secret for access and refresh tokens', () => {
    expect(() => validateEnv(prod({ jwt: { secret: STRONG, refreshSecret: STRONG } })))
      .toThrow(/different/);
  });

  it('refuses to start when codes can be neither emailed nor shown', () => {
    expect(() => validateEnv(prod({ mail: { url: '' }, otp: { expose: false } }))).toThrow(/SMTP_URL/);
  });

  it('allows a demo deployment that shows codes on screen', () => {
    expect(() => validateEnv(prod({ mail: { url: '' }, otp: { expose: true } }))).not.toThrow();
  });

  it('keeps weak secrets allowed outside production', () => {
    expect(() => validateEnv({ isProduction: false, jwt: { secret: 'x', refreshSecret: 'y' } })).not.toThrow();
  });
});

describe('Verification email', () => {
  it('sends the code to the new user', async () => {
    const mailer = createMailer({ jsonTransport: true }, 'InternLoom <no-reply@example.com>');
    expect(mailer.enabled).toBe(true);
    const info = await mailer.sendVerificationCode({ to: 'new@example.com', code: '123456' });
    const message = JSON.parse(info.message);
    expect(message.to[0].address).toBe('new@example.com');
    expect(message.from.address).toBe('no-reply@example.com');
    expect(message.subject).toContain('123456');
    expect(message.text).toContain('123456');
  });

  it('does nothing when no mail server is configured', async () => {
    const mailer = createMailer(null);
    expect(mailer.enabled).toBe(false);
    await expect(mailer.sendVerificationCode({ to: 'x@example.com', code: '1' })).resolves.toBeNull();
  });
});

describe('Mail server failure', () => {
  let app;
  let isolatedPrisma;
  beforeAll(() => {
    process.env.SMTP_URL = 'smtp://127.0.0.1:1';
    jest.isolateModules(() => {
      app = require('../src/app');
      isolatedPrisma = require('../src/config/database');
    });
  });
  afterAll(async () => {
    delete process.env.SMTP_URL;
    await isolatedPrisma.$disconnect();
  });

  it('still creates the account so the user can ask for a new code', async () => {
    const email = `mailfail-${Date.now()}@test.com`;
    const res = await request(app).post('/api/auth/register')
      .send({ email, password: 'Password123', role: 'STUDENT', name: 'Mail Fail' });
    expect(res.status).toBe(201);
    expect(res.body.data.otp).toBeUndefined();

    const resend = await request(app).post('/api/auth/resend-otp').send({ email });
    expect(resend.status).toBe(503);
    expect(resend.body.message).toMatch(/couldn't send/i);
  }, 30000);
});

describe('Demo data on first boot', () => {
  beforeAll(async () => {
    await setupTestData();
  });

  it('leaves a database that already has users untouched', async () => {
    const before = await prisma.user.count();
    expect(before).toBeGreaterThan(0);
    await expect(seedIfEmpty(prisma)).resolves.toBe(false);
    expect(await prisma.user.count()).toBe(before);
    expect(await prisma.user.findUnique({ where: { email: 'alice@student.com' } })).toBeNull();
  });

  it('loads the demo accounts into an empty database', async () => {
    await prisma.auditLog.deleteMany();
    await prisma.notification.deleteMany();
    await prisma.application.deleteMany();
    await prisma.job.deleteMany();
    await prisma.student.deleteMany();
    await prisma.company.deleteMany();
    await prisma.user.deleteMany();
    await expect(seedIfEmpty(prisma)).resolves.toBe(true);
    expect(await prisma.user.findUnique({ where: { email: 'alice@student.com' } })).not.toBeNull();
  }, 30000);
});
