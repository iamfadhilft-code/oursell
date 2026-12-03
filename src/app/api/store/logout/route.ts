import { NextRequest, NextResponse } from 'next/server';
import { readStoreSessionFromRequest, STORE_SESSION_COOKIE } from '@/lib/auth/serverSession';
import { createSupabaseServerClient, getSupabaseServerClient } from '@/lib/supabase/server';

export async function POST(request: NextRequest) {
  const session = readStoreSessionFromRequest(request);
  if (session?.sessionToken) {
    const supabase = getSupabaseServerClient();
    if (supabase) {
      try {
        await (supabase as any).rpc('rpc_store_logout', { p_session_token: session.sessionToken });
      } catch {
        // Non-fatal
      }
    }
  }

  try {
    const ssrClient = await createSupabaseServerClient();
    if (ssrClient) {
      await ssrClient.auth.signOut();
    }
  } catch {
    // Non-fatal
  }

  const response = NextResponse.json({ success: true, message: 'Terminal session cleared' });
  response.cookies.delete(STORE_SESSION_COOKIE);
  return response;
}
