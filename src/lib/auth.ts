import { auth0 } from '@/lib/auth0';
import { db } from '@/lib/db';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { Role } from '@prisma/client';

export async function currentUser() {
  const session = await auth0.getSession();
  if (!session?.user?.sub) return null;
  return db.user.upsert({
    where: { auth0Subject: session.user.sub },
    update: { email: session.user.email ?? '', name: session.user.name ?? null, avatarUrl: session.user.picture ?? null },
    create: { auth0Subject: session.user.sub, email: session.user.email ?? '', name: session.user.name ?? null, avatarUrl: session.user.picture ?? null },
  });
}

export async function requireOrg(roles?: Role[]) {
  const user = await currentUser();
  if (!user) return { error: NextResponse.json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in required' } }, { status: 401 }) };
  const jar = await cookies();
  const selectedId = jar.get('arcticshift_workspace')?.value;
  let membership = selectedId
    ? await db.organizationMember.findFirst({ where: { userId: user.id, organizationId: selectedId }, include: { organization: true } })
    : null;
  if (!membership) membership = await db.organizationMember.findFirst({ where: { userId: user.id }, orderBy: { createdAt: 'asc' }, include: { organization: true } });
  if (!membership) return { error: NextResponse.json({ error: { code: 'NO_ORGANIZATION', message: 'Create a workspace first' } }, { status: 403 }) };
  if (roles && !roles.includes(membership.role)) return { error: NextResponse.json({ error: { code: 'FORBIDDEN', message: 'Insufficient permissions' } }, { status: 403 }) };
  return { user, org: membership.organization, membership };
}
export const writers = [Role.OWNER, Role.ADMIN, Role.DEVELOPER];
export const admins = [Role.OWNER, Role.ADMIN];
