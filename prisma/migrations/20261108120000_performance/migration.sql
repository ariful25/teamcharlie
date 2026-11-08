-- AlterTable
ALTER TABLE "GuestStay" ADD COLUMN     "bookedNights" INTEGER,
ADD COLUMN     "currency" TEXT,
ADD COLUMN     "payoutCents" INTEGER,
ADD COLUMN     "roomCents" INTEGER;

-- AlterTable
ALTER TABLE "PropertyKnowledgeItem" ADD COLUMN     "calendarError" TEXT,
ADD COLUMN     "calendarSyncedAt" TIMESTAMP(3),
ADD COLUMN     "calendarUrl" TEXT;

-- CreateTable
CREATE TABLE "CalendarBlock" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "uid" TEXT NOT NULL,
    "start" TIMESTAMP(3) NOT NULL,
    "end" TIMESTAMP(3) NOT NULL,
    "kind" TEXT NOT NULL,
    "code" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalendarBlock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CalendarBlock_propertyId_end_idx" ON "CalendarBlock"("propertyId", "end");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarBlock_propertyId_uid_key" ON "CalendarBlock"("propertyId", "uid");

-- AddForeignKey
ALTER TABLE "CalendarBlock" ADD CONSTRAINT "CalendarBlock_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "PropertyKnowledgeItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

