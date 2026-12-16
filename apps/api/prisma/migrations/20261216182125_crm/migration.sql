-- AlterTable
ALTER TABLE "campaigns" ADD COLUMN     "channel" "MessageChannel" NOT NULL DEFAULT 'EMAIL',
ADD COLUMN     "message" TEXT,
ADD COLUMN     "notes" TEXT;

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "consentSource" TEXT;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "completedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "tasks_status_dueAt_idx" ON "tasks"("status", "dueAt");
