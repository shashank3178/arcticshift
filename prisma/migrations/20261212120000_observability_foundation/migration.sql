ALTER TABLE "EngineInstallation" ADD COLUMN "encryptedWebhookSecret" TEXT;

CREATE TABLE "ProviderCapability" (
  "id" TEXT NOT NULL,
  "installationId" TEXT NOT NULL,
  "capabilityKey" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "details" JSONB,
  CONSTRAINT "ProviderCapability_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ProviderCapability_installationId_capabilityKey_key" ON "ProviderCapability"("installationId", "capabilityKey");
CREATE INDEX "ProviderCapability_installationId_status_idx" ON "ProviderCapability"("installationId", "status");
ALTER TABLE "ProviderCapability" ADD CONSTRAINT "ProviderCapability_installationId_fkey" FOREIGN KEY ("installationId") REFERENCES "EngineInstallation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ProviderEvent" (
  "id" TEXT NOT NULL,
  "installationId" TEXT NOT NULL,
  "eventKey" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "externalConnectionId" TEXT,
  "externalJobId" TEXT,
  "occurredAt" TIMESTAMP(3),
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "payload" JSONB NOT NULL,
  "processedAt" TIMESTAMP(3),
  "processingError" TEXT,
  CONSTRAINT "ProviderEvent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ProviderEvent_installationId_eventKey_key" ON "ProviderEvent"("installationId", "eventKey");
CREATE INDEX "ProviderEvent_installationId_receivedAt_idx" ON "ProviderEvent"("installationId", "receivedAt");
CREATE INDEX "ProviderEvent_externalJobId_idx" ON "ProviderEvent"("externalJobId");
ALTER TABLE "ProviderEvent" ADD CONSTRAINT "ProviderEvent_installationId_fkey" FOREIGN KEY ("installationId") REFERENCES "EngineInstallation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "MetricObservation" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "jobId" TEXT,
  "metricKey" TEXT NOT NULL,
  "numericValue" DECIMAL(38,6),
  "textValue" TEXT,
  "unit" TEXT,
  "sourceKind" TEXT NOT NULL,
  "quality" TEXT NOT NULL,
  "observedAt" TIMESTAMP(3) NOT NULL,
  "ingestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "calculationVersion" TEXT,
  "dimensions" JSONB,
  CONSTRAINT "MetricObservation_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "MetricObservation_organizationId_metricKey_observedAt_idx" ON "MetricObservation"("organizationId", "metricKey", "observedAt");
CREATE INDEX "MetricObservation_jobId_observedAt_idx" ON "MetricObservation"("jobId", "observedAt");
ALTER TABLE "MetricObservation" ADD CONSTRAINT "MetricObservation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MetricObservation" ADD CONSTRAINT "MetricObservation_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "JobRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
