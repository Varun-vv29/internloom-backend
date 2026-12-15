-- OTP brute-force counter and the reason a job was closed (MANUAL | CAPACITY | DEADLINE)
ALTER TABLE "User" ADD COLUMN "otpAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Job" ADD COLUMN "closedReason" TEXT;
