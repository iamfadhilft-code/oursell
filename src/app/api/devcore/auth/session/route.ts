import { NextRequest, NextResponse } from 'next/server';
import { DEVCORE_SESSION_COOKIE, requireDevCoreSession } from '@/lib/auth/serverSession';

export async function GET(request: NextRequest) {
  const guard = await requireDevCoreSession(request);
  if (!guard.authorized || !guard.user) {
    const res = NextResponse.json({ authenticated: false }, { status: 401 });
    res.cookies.delete(DEVCORE_SESSION_COOKIE);
    return res;
  }

  return NextResponse.json({
    authenticated: true,
    user: {
      id: guard.user.id,
      name: guard.user.name,
      username: guard.user.username,
      email: guard.user.email,
      role: guard.user.role,
      permissions: guard.user.permissions,
      mustChangePassword: false,
      isPermanent: guard.user.isPermanent,
    },
  });
}
