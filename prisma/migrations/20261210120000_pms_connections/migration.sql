-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "IntegrationProvider" ADD VALUE 'HOSTAWAY';
ALTER TYPE "IntegrationProvider" ADD VALUE 'HOSPITABLE';

-- AlterTable
ALTER TABLE "ClientIntegration" ADD COLUMN     "accessTokenEnc" TEXT,
ADD COLUMN     "accessTokenExpiresAt" TIMESTAMP(3),
ADD COLUMN     "connectedById" TEXT,
ADD COLUMN     "credentialsEnc" TEXT,
ADD COLUMN     "lastSyncSummary" JSONB,
ADD COLUMN     "lastSyncedAt" TIMESTAMP(3),
ADD COLUMN     "tokenRequestedAt" TIMESTAMP(3)[] DEFAULT ARRAY[]::TIMESTAMP(3)[];

-- AlterTable
ALTER TABLE "PropertyKnowledgeItem" ADD COLUMN     "pmsListingId" TEXT,
ADD COLUMN     "pmsProvider" TEXT;

-- AlterTable
ALTER TABLE "ListingReview" ADD COLUMN     "externalId" TEXT;

-- AlterTable
ALTER TABLE "GuestStay" ADD COLUMN     "pmsProvider" TEXT,
ADD COLUMN     "pmsReservationId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "PropertyKnowledgeItem_clientId_pmsProvider_pmsListingId_key" ON "PropertyKnowledgeItem"("clientId", "pmsProvider", "pmsListingId");

