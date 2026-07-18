const app = require('./app');
const env = require('./config/env');
const logger = require('./utils/logger');
const prisma = require('./config/database');
const studentService = require('./modules/student/student.service');

const PORT = env.port;

const startServer = async () => {
  try {
    // Verify database connection
    await prisma.$connect();
    logger.info('Database connected successfully');

    app.listen(PORT, () => {
      logger.info(`InternLoom API server running on port ${PORT}`);
      logger.info(`Environment: ${env.nodeEnv}`);
      logger.info(`Health check: http://localhost:${PORT}/api/health`);
      
      // Start background cron jobs
      logger.info('Starting background jobs...');
      // Run immediately on boot to catch up
      studentService.checkAndNotifyIncompleteProfiles().catch(err => 
        logger.error('Error running initial notification job:', err)
      );
      // Run every hour
      setInterval(() => {
        studentService.checkAndNotifyIncompleteProfiles().catch(err => 
          logger.error('Error running background notification job:', err)
        );
      }, 60 * 60 * 1000);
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
