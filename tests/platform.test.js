const request = require('supertest');
const { app, prisma, setupTestData, loginAs } = require('./setup');
const { validateEnv } = require('../src/config/env');

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Platform: health, config, CORS', () => {
  it('health check reports the database as up', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.data.database).toBe('up');
  });

  it('validateEnv throws when JWT_SECRET is missing', () => {
    expect(() => validateEnv({ jwt: { secret: undefined, refreshSecret: 'x' } })).toThrow(/JWT_SECRET/);
  });

  it('validateEnv throws when JWT_REFRESH_SECRET is missing', () => {
    expect(() => validateEnv({ jwt: { secret: 'x', refreshSecret: '' } })).toThrow(/JWT_REFRESH_SECRET/);
  });

  it('does not allow an unknown origin', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'http://evil.test');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('allows the configured frontend origin', async () => {
    const res = await request(app).get('/api/health').set('Origin', 'http://localhost:5173');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });
});

describe('Pagination validation', () => {
  let studentToken;

  beforeAll(async () => {
    await setupTestData();
    studentToken = (await loginAs(request(app), 'teststudent@test.com')).accessToken;
  });

  const get = (url) => request(app).get(url).set('Authorization', `Bearer ${studentToken}`);

  it('rejects a limit above 100', async () => {
    const res = await get('/api/jobs?limit=1000');
    expect(res.status).toBe(400);
  });

  it('rejects a non-numeric page', async () => {
    const res = await get('/api/jobs?page=abc');
    expect(res.status).toBe(400);
  });

  it('returns numeric pagination meta', async () => {
    const res = await get('/api/jobs?page=1&limit=5');
    expect(res.status).toBe(200);
    const { page, limit, total, totalPages } = res.body.meta;
    expect(page).toBe(1);
    expect(limit).toBe(5);
    expect(typeof total).toBe('number');
    expect(totalPages).toBe(Math.ceil(total / 5));
  });

  it('rejects limit=0 on matched jobs', async () => {
    const res = await get('/api/matching/jobs?limit=0');
    expect(res.status).toBe(400);
  });

  it('rejects a limit above 100 on my applications', async () => {
    const res = await get('/api/applications/my-applications?limit=500');
    expect(res.status).toBe(400);
  });

  it('searches job descriptions as well as titles', async () => {
    const res = await get('/api/jobs?search=active%20job%20description');
    expect(res.status).toBe(200);
    expect(res.body.data.map((j) => j.title)).toContain('Active Job');
  });
});

describe('Errors, API docs, routing', () => {
  it('answers malformed JSON with a clear 400', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{bad json');
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Malformed JSON in request body');
  });

  it('serves an OpenAPI 3 document covering the API', async () => {
    const res = await request(app).get('/api/docs.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toMatch(/^3\./);
    expect(Object.keys(res.body.paths).length).toBeGreaterThanOrEqual(30);
  });

  it('serves the Swagger UI', async () => {
    const res = await request(app).get('/api/docs/');
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/swagger/i);
  });

  it('keeps unknown /api routes as JSON 404s', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});
