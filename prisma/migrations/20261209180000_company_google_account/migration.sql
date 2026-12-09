-- AlterTable
ALTER TABLE "TeamSettings" ADD COLUMN     "googleAccountEmail" TEXT,
ADD COLUMN     "googleCheckedAt" TIMESTAMP(3),
ADD COLUMN     "googleConnectedAt" TIMESTAMP(3),
ADD COLUMN     "googleError" TEXT,
ADD COLUMN     "googleRefreshTokenEnc" TEXT;

