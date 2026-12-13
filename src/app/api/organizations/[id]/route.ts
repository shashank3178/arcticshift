import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { NextResponse } from 'next/server';
import { z } from 'zod';
type Context = { params: Promise<{ id: string }> };
const schema = z.object({ name: z.string().trim().min(2).max(80) });
async function membership(userId: string, organizationId: string) {
  return db.organizationMember.findFirst({ where: { userId, organizationId }, include: { organization: true } });
}
export async function PATCH(request: Request, { params }: Context) {
  const user = await currentUser(); if (!user) return NextResponse.json({ error: { message: 'Sign in required.' } }, { status: 401 });
  const { id } = await params; const member = await membership(user.id, id);
  if (!member || !['OWNER','ADMIN'].includes(member.role)) return NextResponse.json({ error: { message: 'Only workspace owners and admins can rename this workspace.' } }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: { message: 'Enter a workspace name between 2 and 80 characters.' } }, { status: 400 });
  const organization = await db.organization.update({ where: { id }, data: { name: parsed.data.name } });
  return NextResponse.json({ organization });
}
export async function DELETE(_request: Request, { params }: Context) {
  const user = await currentUser(); if (!user) return NextResponse.json({ error: { message: 'Sign in required.' } }, { status: 401 });
  const { id } = await params; const member = await membership(user.id, id);
  if (!member || member.role !== 'OWNER') return NextResponse.json({ error: { message: 'Only the workspace owner can delete this workspace.' } }, { status: 403 });
  const count = await db.organization.count({ where: { members: { some: { userId: user.id } } } });
  if (count <= 1) return NextResponse.json({ error: { message: 'Create or join another workspace before deleting your only workspace.' } }, { status: 409 });
  const resources = await db.organization.findUnique({ where: { id }, select: { _count: { select: { projects: true, integrations: true, pipelines: true, installations: true, jobs: true } } } });
  if (!resources) return NextResponse.json({ error: { message: 'Workspace not found.' } }, { status: 404 });
  if (Object.values(resources._count).some(value => value > 0)) return NextResponse.json({ error: { message: 'This workspace still contains projects, integrations, pipelines or installations. Remove those resources before deleting it.' } }, { status: 409 });
  await db.organization.delete({ where: { id } });
  return NextResponse.json({ success: true });
}
