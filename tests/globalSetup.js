const { execSync } = require('child_process');
const path = require('path');

// Bring prisma/test.db up to the current migrations once per test run.
// Non-destructive: per-suite fixtures (tests/setup.js) clear the tables.
module.exports = async () => {
  execSync('npx prisma migrate deploy', {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: 'file:./test.db', CHECKPOINT_DISABLE: '1' },
    stdio: 'pipe',
  });
};
