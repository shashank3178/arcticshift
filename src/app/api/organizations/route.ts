import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { z } from 'zod';

const schema = z.object({ name: z.string().trim().min(2).max(80) });
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: { message: 'Sign in required' } }, { status: 401 });
  const organizations = await db.organization.findMany({ where: { members: { some: { userId: user.id } } }, include: { members: { where: { userId: user.id }, select: { role: true } } }, orderBy: { createdAt: 'asc' } });
  const selected = (await cookies()).get('arcticshift_workspace')?.value;
  const activeOrganizationId = organizations.some(org => org.id === selected) ? selected : organizations[0]?.id ?? null;
  return NextResponse.json({ organizations, activeOrganizationId });
}
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: { message: 'Sign in required' } }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: { message: 'Enter a workspace name between 2 and 80 characters.' } }, { status: 400 });
  const slug = parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + crypto.randomUUID().slice(0, 6);
  const organization = await db.organization.create({ data: { name: parsed.data.name, slug, members: { create: { userId: user.id, role: 'OWNER' } } } });
  const response = NextResponse.json({ organization }, { status: 201 });
  response.cookies.set('arcticshift_workspace', organization.id, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 365 });
  return response;
}
