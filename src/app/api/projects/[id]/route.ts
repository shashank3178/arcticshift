import { requireOrg, writers, admins } from '@/lib/auth';
import { db } from '@/lib/db';
import { projectSchema } from '@/lib/validation';
import { NextResponse } from 'next/server';

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Context) {
  const auth = await requireOrg();
  if (auth.error) return auth.error;
  const { id } = await params;
  const project = await db.project.findFirst({
    where: { id, organizationId: auth.org.id },
    include: {
      integrations: true,
      pipelines: { include: { source: true, destination: true, jobs: { take: 5, orderBy: { createdAt: 'desc' } } } },
    },
  });
  return project
    ? NextResponse.json({ project: { ...project, pipelines: project.pipelines.map(pipeline => ({ ...pipeline, jobs: pipeline.jobs.map(job => ({ ...job, bytesSynced: job.bytesSynced?.toString() ?? null, rowsSynced: job.rowsSynced?.toString() ?? null })) })) } })
    : NextResponse.json({ error: { message: 'Project not found.' } }, { status: 404 });
}

export async function PATCH(request: Request, { params }: Context) {
  const auth = await requireOrg(writers);
  if (auth.error) return auth.error;
  const { id } = await params;
  const parsed = projectSchema.partial().safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: { message: 'Invalid project details.', issues: parsed.error.flatten() } }, { status: 400 });
  const existing = await db.project.findFirst({ where: { id, organizationId: auth.org.id } });
  if (!existing) return NextResponse.json({ error: { message: 'Project not found.' } }, { status: 404 });
  const project = await db.project.update({ where: { id }, data: parsed.data });
  await db.auditEvent.create({ data: { organizationId: auth.org.id, userId: auth.user.id, action: 'project.updated', resourceType: 'Project', resourceId: id } });
  return NextResponse.json({ project });
}

export async function DELETE(_request: Request, { params }: Context) {
  const auth = await requireOrg(admins);
  if (auth.error) return auth.error;
  const { id } = await params;
  const existing = await db.project.findFirst({
    where: { id, organizationId: auth.org.id },
    select: { id: true, _count: { select: { integrations: true, pipelines: true } } },
  });
  if (!existing) return NextResponse.json({ error: { message: 'Project not found.' } }, { status: 404 });
  if (existing._count.integrations || existing._count.pipelines) {
    return NextResponse.json({
      error: { code: 'PROJECT_NOT_EMPTY', message: 'Remove or move the project integrations and pipelines before deleting this project.' },
    }, { status: 409 });
  }
  await db.project.delete({ where: { id } });
  await db.auditEvent.create({ data: { organizationId: auth.org.id, userId: auth.user.id, action: 'project.deleted', resourceType: 'Project', resourceId: id } });
  return new NextResponse(null, { status: 204 });
}
