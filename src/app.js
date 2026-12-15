const path = require('path');
const fs = require('fs');
const express = require('express');
const swaggerUi = require('swagger-ui-express');
const openapi = require('./docs/openapi');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const errorHandler = require('./middleware/errorHandler');
const rateLimiter = require('./middleware/rateLimiter');
const ApiError = require('./utils/ApiError');
const env = require('./config/env');
const prisma = require('./config/database');

// Route imports
const authRoutes = require('./modules/auth/auth.routes');
const studentRoutes = require('./modules/student/student.routes');
const companyRoutes = require('./modules/company/company.routes');
const jobRoutes = require('./modules/job/job.routes');
const matchingRoutes = require('./modules/matching/matching.routes');
const applicationRoutes = require('./modules/application/application.routes');
const notificationRoutes = require('./modules/notification/notification.routes');
const dashboardRoutes = require('./modules/dashboard/dashboard.routes');

const app = express();
if (env.trustProxy) app.set('trust proxy', env.trustProxy);

// ─── Global Middleware ──────────────────────────────────────────────────────
// Security headers. Swagger UI needs inline scripts/styles, so it gets a relaxed CSP.
const strictHelmet = helmet();
const docsHelmet = helmet({ contentSecurityPolicy: false });
app.use((req, res, next) => (req.path.startsWith('/api/docs') ? docsHelmet : strictHelmet)(req, res, next));
app.use(cors({ origin: env.corsOrigins, credentials: true }));
app.use(express.json({ limit: '1mb' }));    // JSON body parser
app.use(express.urlencoded({ extended: true }));
// Request logging: plain lines in production, and no line per health probe.
if (!env.isTest) {
  app.use(morgan(env.isProduction ? 'short' : 'dev', { skip: (req) => req.path === '/api/health' }));
}
app.use(rateLimiter);                       // Rate limiting (Bonus A)

// ─── Health Check ───────────────────────────────────────────────────────────
app.get('/api/health', async (req, res) => {
  let database = 'up';
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    database = 'down';
  }
  res.status(database === 'up' ? 200 : 503).json({
    success: database === 'up',
    message: database === 'up' ? 'InternLoom API is running' : 'Database unavailable',
    data: {
      version: '1.0.0',
      database,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    },
  });
});

// ─── API Docs ───────────────────────────────────────────────────────────────
app.get('/api/docs.json', (req, res) => res.json(openapi));
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi, { customSiteTitle: 'InternLoom API' }));

// ─── API Routes ─────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/companies', companyRoutes);
app.use('/api/jobs', jobRoutes);
app.use('/api/matching', matchingRoutes);
app.use('/api/applications', applicationRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/dashboard', dashboardRoutes);

// ─── Built frontend (single-process deploy) ─────────────────────────────────
// When frontend/dist exists, serve it and fall back to index.html for client routes.
const frontendDist = path.join(__dirname, '..', 'frontend', 'dist');
if (!env.isTest && fs.existsSync(path.join(frontendDist, 'index.html'))) {
  app.use(express.static(frontendDist, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/api(\/|$)).*/, (req, res) => res.sendFile(path.join(frontendDist, 'index.html')));
}

// ─── 404 Handler ────────────────────────────────────────────────────────────
app.all('*', (req, res, next) => {
  next(ApiError.notFound(`Route ${req.method} ${req.originalUrl} not found`));
});

// ─── Global Error Handler ───────────────────────────────────────────────────
app.use(errorHandler);

module.exports = app;
