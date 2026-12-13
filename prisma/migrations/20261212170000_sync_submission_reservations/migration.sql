CREATE TYPE "SyncSubmissionStatus" AS ENUM ('SUBMITTING', 'ACCEPTED', 'REJECTED', 'UNKNOWN');

CREATE TABLE "SyncSubmission" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "pipelineId" TEXT NOT NULL,
  "requestKey" TEXT NOT NULL,
  "status" "SyncSubmissionStatus" NOT NULL DEFAULT 'SUBMITTING',
  "kind" TEXT NOT NULL DEFAULT 'RUN',
  "retryOfJobId" TEXT,
  "externalJobId" TEXT,
  "errorSummary" TEXT,
  "lastCheckedAt" TIMESTAMP(3),
  "acceptedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SyncSubmission_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SyncSubmission_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SyncSubmission_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "Pipeline"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "SyncSubmission_organizationId_requestKey_key" ON "SyncSubmission"("organizationId", "requestKey");
CREATE INDEX "SyncSubmission_pipelineId_status_createdAt_idx" ON "SyncSubmission"("pipelineId", "status", "createdAt");
CREATE INDEX "SyncSubmission_status_createdAt_idx" ON "SyncSubmission"("status", "createdAt");
CREATE UNIQUE INDEX "SyncSubmission_one_unresolved_per_pipeline"
  ON "SyncSubmission"("pipelineId")
  WHERE "status" IN ('SUBMITTING', 'UNKNOWN');
