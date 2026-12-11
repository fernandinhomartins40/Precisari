-- Admin second factor (TOTP). Only adds nullable columns: no existing row changes.
ALTER TABLE "User" ADD COLUMN "totpSecretEnc" TEXT;
ALTER TABLE "User" ADD COLUMN "totpEnabledAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "totpLastStep" INTEGER;
ALTER TABLE "RefreshToken" ADD COLUMN "mfaAt" TIMESTAMP(3);
