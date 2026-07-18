-- AlterTable
ALTER TABLE "Application" ADD COLUMN "deletedAt" DATETIME;

-- AlterTable
ALTER TABLE "Company" ADD COLUMN "deletedAt" DATETIME;

-- AlterTable
ALTER TABLE "Job" ADD COLUMN "deletedAt" DATETIME;

-- AlterTable
ALTER TABLE "Student" ADD COLUMN "deletedAt" DATETIME;

-- AlterTable
ALTER TABLE "User" ADD COLUMN "deletedAt" DATETIME;
