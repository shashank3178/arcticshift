-- Complete execution lifecycle and normalized attempt/stream observability.
-- IF NOT EXISTS keeps this safe on databases where the columns were provisioned
-- by an earlier preview migration.
ALTER TABLE "ProviderEvent"
  ADD COLUMN IF NOT EXISTS "processingAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "processingStartedAt" TIMESTAMP(3);

ALTER TABLE "JobRun"
  ADD COLUMN IF NOT EXISTS "attemptNumber" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "retryOfJobId" TEXT,
  ADD COLUMN IF NOT EXISTS "retryKey" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "JobRun_retryKey_key" ON "JobRun"("retryKey");
CREATE INDEX IF NOT EXISTS "JobRun_retryOfJobId_idx" ON "JobRun"("retryOfJobId");
DO $$ BEGIN
  ALTER TABLE "JobRun" ADD CONSTRAINT "JobRun_retryOfJobId_fkey"
    FOREIGN KEY ("retryOfJobId") REFERENCES "JobRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "JobAttempt" (
  "id" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "attemptNumber" INTEGER NOT NULL,
  "externalAttemptId" TEXT,
  "status" TEXT NOT NULL,
  "startedAt" TIMESTAMP(3),
  "finishedAt" TIMESTAMP(3),
  "bytesSynced" BIGINT,
  "rowsSynced" BIGINT,
  "errorSummary" TEXT,
  "sourceKind" TEXT NOT NULL,
  "observedAt" TIMESTAMP(3) NOT NULL,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "JobAttempt_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "JobAttempt_jobId_attemptNumber_key" ON "JobAttempt"("jobId", "attemptNumber");
CREATE INDEX IF NOT EXISTS "JobAttempt_jobId_observedAt_idx" ON "JobAttempt"("jobId", "observedAt");
DO $$ BEGIN
  ALTER TABLE "JobAttempt" ADD CONSTRAINT "JobAttempt_jobId_fkey"
    FOREIGN KEY ("jobId") REFERENCES "JobRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "StreamMetricObservation" (
  "id" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "attemptNumber" INTEGER,
  "streamName" TEXT NOT NULL,
  "namespace" TEXT,
  "metricKey" TEXT NOT NULL,
  "numericValue" DECIMAL(38,6),
  "unit" TEXT,
  "sourceKind" TEXT NOT NULL,
  "quality" TEXT NOT NULL,
  "observedAt" TIMESTAMP(3) NOT NULL,
  "dimensions" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StreamMetricObservation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "StreamMetricObservation_jobId_streamName_observedAt_idx"
  ON "StreamMetricObservation"("jobId", "streamName", "observedAt");
CREATE INDEX IF NOT EXISTS "StreamMetricObservation_jobId_attemptNumber_idx"
  ON "StreamMetricObservation"("jobId", "attemptNumber");
DO $$ BEGIN
  ALTER TABLE "StreamMetricObservation" ADD CONSTRAINT "StreamMetricObservation_jobId_fkey"
    FOREIGN KEY ("jobId") REFERENCES "JobRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
