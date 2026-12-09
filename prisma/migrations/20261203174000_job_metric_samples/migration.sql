CREATE TABLE "JobMetricSample" (
  "id" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "sampledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "bytesSynced" BIGINT,
  "rowsSynced" BIGINT,
  CONSTRAINT "JobMetricSample_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "JobMetricSample_jobId_sampledAt_idx" ON "JobMetricSample"("jobId", "sampledAt");
ALTER TABLE "JobMetricSample" ADD CONSTRAINT "JobMetricSample_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;