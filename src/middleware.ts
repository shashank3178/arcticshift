import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { auth0 } from '@/lib/auth0';

export async function middleware(request: NextRequest) {
  // Provider callbacks authenticate with the per-installation webhook secret,
  // not an interactive Auth0 browser session.
  if (
    request.nextUrl.pathname.startsWith('/api/webhooks/airbyte/') ||
    request.nextUrl.pathname === '/api/internal/observability/worker'
  ) {
    // Both endpoints enforce their own constant-time shared-secret authentication.
    return NextResponse.next();
  }

  const response = await auth0.middleware(request);
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) && request.nextUrl.pathname.startsWith('/api/')) {
    const origin = request.headers.get('origin');
    if (origin && origin !== request.nextUrl.origin) {
      return NextResponse.json({ error: { code: 'CSRF_REJECTED', message: 'Cross-origin mutation rejected' } }, { status: 403 });
    }
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)'],
};
