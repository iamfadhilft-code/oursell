import { NextRequest, NextResponse } from 'next/server';
import {
  clearOllieSessionCookie,
  getOllieSupabaseClient,
  readOllieTokenFromRequest,
  resolveOllieSession,
} from '@/lib/ollie/ollieSession';

export async function GET(request: NextRequest) {
  const resolved = await resolveOllieSession(request);
  if (resolved.ok) {
    return NextResponse.json({
      success: true,
      authenticated: true,
      user: resolved.user,
    });
  }

  const response = NextResponse.json({
    success: resolved.status !== 503,
    authenticated: false,
    expired: resolved.expired,
    user: null,
    error: resolved.expired || resolved.status === 503 ? resolved.error : undefined,
  });

  if (resolved.hasCookie && resolved.expired) {
    clearOllieSessionCookie(response);
  }

  return response;
}

export async function DELETE(request: NextRequest) {
  const token = readOllieTokenFromRequest(request);
  const supabase = getOllieSupabaseClient();
  if (token && supabase) {
    await (supabase as any).rpc('rpc_ollie_revoke_session', {
      p_session_token: token,
    });
  }
  const response = NextResponse.json({ success: true });
  clearOllieSessionCookie(response);
  return response;
}
