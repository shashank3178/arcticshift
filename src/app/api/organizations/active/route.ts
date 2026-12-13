import { currentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { NextResponse } from 'next/server';
import { z } from 'zod';

const schema = z.object({ organizationId: z.string().min(1) });
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: { message: 'Sign in required.' } }, { status: 401 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: { message: 'Choose a valid workspace.' } }, { status: 400 });
  const membership = await db.organizationMember.findFirst({ where: { userId: user.id, organizationId: parsed.data.organizationId } });
  if (!membership) return NextResponse.json({ error: { message: 'You do not have access to that workspace.' } }, { status: 403 });
  const response = NextResponse.json({ success: true });
  response.cookies.set('arcticshift_workspace', membership.organizationId, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 365 });
  return response;
}
