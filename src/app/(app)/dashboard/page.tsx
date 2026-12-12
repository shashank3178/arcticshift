import { requireOrg } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import DashboardObservability from "@/components/dashboard-observability";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function Dashboard() {
  const auth = await requireOrg();
  if (auth.error) redirect("/onboarding");
  const organizationId = auth.org.id;
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [
    projects, integrations, pipelines, totalJobs, running, succeeded, failed, cancelled,
    jobs, observations, installations, healthy, capabilitiesAvailable, capabilitiesUnknown,
    webhookPending, events,
  ] = await Promise.all([
    db.project.count({ where: { organizationId, status: "ACTIVE" } }),
    db.integration.count({ where: { organizationId } }),
    db.pipeline.count({ where: { organizationId } }),
    db.jobRun.count({ where: { organizationId } }),
    db.jobRun.count({ where: { organizationId, status: { in: ["RUNNING", "QUEUED", "PENDING"] } } }),
    db.jobRun.count({ where: { organizationId, status: "SUCCEEDED" } }),
    db.jobRun.count({ where: { organizationId, status: "FAILED" } }),
    db.jobRun.count({ where: { organizationId, status: "CANCELLED" } }),
    db.jobRun.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { pipeline: { select: { id: true, name: true, project: { select: { name: true } } } } },
    }),
    db.metricObservation.findMany({
      where: { organizationId, observedAt: { gte: since }, quality: "OBSERVED", metricKey: { in: ["rows_synced", "bytes_synced"] } },
      orderBy: { observedAt: "desc" },
      take: 2000,
      select: { jobId: true, metricKey: true, numericValue: true, unit: true, quality: true, sourceKind: true, observedAt: true },
    }),
    db.engineInstallation.count({ where: { organizationId, enabled: true } }),
    db.engineInstallation.count({ where: { organizationId, enabled: true, lastSuccessAt: { not: null } } }),
    db.providerCapability.count({ where: { installation: { organizationId }, status: "AVAILABLE" } }),
    db.providerCapability.count({ where: { installation: { organizationId }, status: "UNKNOWN" } }),
    db.providerEvent.count({ where: { installation: { organizationId }, processedAt: null } }),
    db.auditEvent.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 6, select: { action: true, createdAt: true } }),
  ]);

  return <DashboardObservability
    totals={{ projects, integrations, pipelines, jobs: totalJobs, running, succeeded, failed, cancelled }}
    jobs={jobs.map(job => ({
      ...job,
      bytesSynced: job.bytesSynced?.toString() ?? null,
      rowsSynced: job.rowsSynced?.toString() ?? null,
      createdAt: job.createdAt.toISOString(),
      startedAt: job.startedAt?.toISOString() ?? null,
      finishedAt: job.finishedAt?.toISOString() ?? null,
    }))}
    observations={observations.map(item => ({
      ...item,
      numericValue: item.numericValue?.toString() ?? null,
      observedAt: item.observedAt.toISOString(),
    }))}
    health={{ installations, healthy, capabilitiesAvailable, capabilitiesUnknown, webhookPending }}
    activity={events.map(event => ({ action: event.action, createdAt: event.createdAt.toISOString() }))}
    generatedAt={new Date().toISOString()}
  />;
}
