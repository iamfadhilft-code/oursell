import { NextRequest, NextResponse } from 'next/server';
import {
  clearOllieSessionCookie,
  getOllieSupabaseClient,
  readOllieTokenFromRequest,
} from '@/lib/ollie/ollieSession';

export async function POST(request: NextRequest) {
  const token = readOllieTokenFromRequest(request);
  const supabase = getOllieSupabaseClient();
  if (token && supabase) {
    try {
      await (supabase as any).rpc('rpc_ollie_revoke_session', {
        p_session_token: token,
      });
    } catch {
      // Best-effort server revocation; always clear cookie
    }
  }

  const response = NextResponse.json({ success: true });
  clearOllieSessionCookie(response);
  return response;
}
