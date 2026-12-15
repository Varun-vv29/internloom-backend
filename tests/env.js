// Loaded by jest (setupFiles) before any test module: point everything at the
// throwaway test database so a test run never touches prisma/dev.db.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'file:./test.db';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_access_secret';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test_refresh_secret';
