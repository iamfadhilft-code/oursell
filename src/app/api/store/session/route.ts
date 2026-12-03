import { NextRequest, NextResponse } from 'next/server';
import {
  requireStoreSession,
  sanitizeSessionForClient,
  STORE_SESSION_COOKIE,
} from '@/lib/auth/serverSession';

export async function GET(request: NextRequest) {
  const guard = await requireStoreSession(request);
  if (!guard.authorized || !guard.session) {
    const res = NextResponse.json({ authenticated: false, session: null }, { status: 401 });
    res.cookies.delete(STORE_SESSION_COOKIE);
    return res;
  }

  return NextResponse.json({
    authenticated: true,
    session: sanitizeSessionForClient(guard.session),
  });
}
