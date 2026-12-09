import { requireOrg, writers } from '@/lib/auth';
import { db } from '@/lib/db';
import { engineFor } from '@/lib/data-service/client';
import { NextResponse } from 'next/server';

const activeStatuses = ['PENDING', 'QUEUED', 'RUNNING'] as const;

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;

  const { id } = await params;
  const pipeline = await db.pipeline.findFirst({
    where: { id, organizationId: auth.org.id },
    include: { source: { select: { installationId: true } }, destination: { select: { installationId: true } } },
  });
  if (!pipeline) return NextResponse.json({ error: { code: 'PIPELINE_NOT_FOUND', message: 'Pipeline not found.' } }, { status: 404 });
  if (pipeline.source.installationId !== pipeline.destination.installationId) {
    return NextResponse.json({ error: { code: 'INSTALLATION_MISMATCH', message: 'Pipeline resources are not on the same installation.' } }, { status: 400 });
  }

  const activeJob = await db.jobRun.findFirst({
    where: { pipelineId: pipeline.id, organizationId: auth.org.id, status: { in: [...activeStatuses] } },
    orderBy: { createdAt: 'desc' },
  });
  if (activeJob) {
    return NextResponse.json({ error: { code: 'SYNC_ALREADY_RUNNING', message: 'A sync for this pipeline is already pending or running.', jobId: activeJob.id } }, { status: 409 });
  }

  try {
    const client = await engineFor(auth.org.id, pipeline.source.installationId);
    const external = await client.request<{ jobId?: string | number }>('jobs', {
      method: 'POST',
      body: JSON.stringify({ connectionId: pipeline.externalConnectionId, jobType: 'sync' }),
    });
    if (!external.jobId) throw new Error('the connected service did not return a job ID.');

    const job = await db.jobRun.create({
      data: { organizationId: auth.org.id, pipelineId: pipeline.id, externalJobId: String(external.jobId), status: 'PENDING', jobType: 'sync' },
    });
    await db.pipeline.update({ where: { id: pipeline.id }, data: { status: 'ACTIVE' } });
    await db.auditEvent.create({
      data: { organizationId: auth.org.id, userId: auth.user.id, action: 'pipeline.sync.started', resourceType: 'JobRun', resourceId: job.id },
    });
    return NextResponse.json({ job }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not start the connected service sync.';
    return NextResponse.json({ error: { code: 'DATA_SYNC_START_FAILED', message } }, { status: 502 });
  }
}
