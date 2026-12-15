const app = require('./app');
const env = require('./config/env');
const logger = require('./utils/logger');
const prisma = require('./config/database');
const studentService = require('./modules/student/student.service');
const jobService = require('./modules/job/job.service');
const mailer = require('./utils/mailer');
const { seedIfEmpty } = require('../prisma/seed');

const PORT = env.port;

const startServer = async () => {
  try {
    env.validateEnv();
    if (env.otp.expose) {
      logger.warn('EXPOSE_OTP is on: verification codes are returned in API responses. '
        + 'Anyone who knows an email can verify it. Set SMTP_URL and EXPOSE_OTP=false for a real deployment.');
    }
    logger.info(mailer.enabled ? 'Verification emails: SMTP' : 'Verification emails: off (no SMTP_URL)');

    // Verify database connection
    await prisma.$connect();
    logger.info('Database connected successfully');

    if (env.seedDemo && (await seedIfEmpty(prisma))) {
      logger.info('Loaded demo accounts into the empty database (SEED_DEMO=true)');
    }

    app.listen(PORT, () => {
      logger.info(`InternLoom API server running on port ${PORT}`);
      logger.info(`Environment: ${env.nodeEnv}`);
      logger.info(`Health check: http://localhost:${PORT}/api/health`);
      
      // Start background cron jobs
      logger.info('Starting background jobs...');
      const runJobs = () => {
        studentService.checkAndNotifyIncompleteProfiles().catch((err) =>
          logger.error('Profile reminder job failed', { error: err.message }));
        jobService.closeExpiredJobs()
          .then((n) => n && logger.info(`Closed ${n} expired job(s)`))
          .catch((err) => logger.error('Expired job sweep failed', { error: err.message }));
      };
      runJobs(); // catch up on boot
      setInterval(runJobs, 60 * 60 * 1000).unref();
    });
  } catch (error) {
    logger.error('Failed to start server', { error: error.message });
    process.exit(1);
  }
};

// Graceful shutdown
const shutdown = async () => {
  logger.info('Shutting down gracefully...');
  await prisma.$disconnect();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

startServer();
