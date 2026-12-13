CREATE TYPE "AlertRuleType" AS ENUM ('REPEATED_FAILURES', 'NO_SUCCESS', 'LONG_RUNNING', 'STALE_TELEMETRY', 'THROUGHPUT_REGRESSION');
CREATE TYPE "AlertStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED');

CREATE TABLE "AlertRule" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "createdById" TEXT,
  "pipelineId" TEXT,
  "name" TEXT NOT NULL,
  "type" "AlertRuleType" NOT NULL,
  "severity" TEXT NOT NULL DEFAULT 'WARNING',
  "enabled" BOOLEAN NOT NULL DEFAULT TRUE,
  "threshold" INTEGER NOT NULL DEFAULT 3,
  "windowMinutes" INTEGER NOT NULL DEFAULT 60,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AlertRule_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AlertIncident" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "ruleId" TEXT NOT NULL,
  "pipelineId" TEXT,
  "jobId" TEXT,
  "dedupeKey" TEXT NOT NULL,
  "status" "AlertStatus" NOT NULL DEFAULT 'OPEN',
  "severity" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "context" JSONB,
  "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "acknowledgedAt" TIMESTAMP(3),
  "resolvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AlertIncident_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AlertIncident_organizationId_dedupeKey_key" ON "AlertIncident"("organizationId", "dedupeKey");
CREATE INDEX "AlertRule_organizationId_enabled_type_idx" ON "AlertRule"("organizationId", "enabled", "type");
CREATE INDEX "AlertRule_pipelineId_enabled_idx" ON "AlertRule"("pipelineId", "enabled");
CREATE INDEX "AlertIncident_organizationId_status_lastSeenAt_idx" ON "AlertIncident"("organizationId", "status", "lastSeenAt");
CREATE INDEX "AlertIncident_ruleId_status_idx" ON "AlertIncident"("ruleId", "status");

ALTER TABLE "AlertRule" ADD CONSTRAINT "AlertRule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AlertRule" ADD CONSTRAINT "AlertRule_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AlertRule" ADD CONSTRAINT "AlertRule_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "Pipeline"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AlertIncident" ADD CONSTRAINT "AlertIncident_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AlertIncident" ADD CONSTRAINT "AlertIncident_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "AlertRule"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AlertIncident" ADD CONSTRAINT "AlertIncident_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "Pipeline"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AlertIncident" ADD CONSTRAINT "AlertIncident_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;
