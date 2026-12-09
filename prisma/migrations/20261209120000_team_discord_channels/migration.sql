-- AlterTable
ALTER TABLE "Squad" ADD COLUMN     "discordChannelId" TEXT,
ADD COLUMN     "discordWebhook" TEXT;


-- Data fix (hand-written): tasks made by Listing Health and the Reviews
-- pipeline were created without a team, so team leads and staff never saw
-- them. Give every task that has a client but no team its client's team.
UPDATE "Task" AS t
SET "squadId" = c."squadId"
FROM "Client" AS c
WHERE t."clientId" = c."id"
  AND t."squadId" IS NULL
  AND c."squadId" IS NOT NULL;
