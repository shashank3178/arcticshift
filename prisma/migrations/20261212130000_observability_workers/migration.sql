ALTER TABLE "ProviderEvent"
  ADD COLUMN "processingAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "processingStartedAt" TIMESTAMP(3);

CREATE INDEX "ProviderEvent_processedAt_receivedAt_idx"
  ON "ProviderEvent"("processedAt", "receivedAt");

CREATE INDEX "JobRun_status_createdAt_idx"
  ON "JobRun"("status", "createdAt");
