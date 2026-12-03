import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext } from '@/lib/auth/connectSession';

const VALID_STATUSES = new Set(['online', 'away', 'busy', 'offline']);

export async function POST(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  try {
    const body = await request.json().catch(() => ({}));
    const status = VALID_STATUSES.has(body.status) ? body.status : 'online';
    const nowIso = new Date().toISOString();

    const { error } = await ctx.supabase.from('user_presence').upsert({
      staff_id: ctx.staffId,
      business_id: ctx.businessId,
      status,
      last_seen_at: nowIso,
      updated_at: nowIso,
    });

    if (error) {
      // Non-fatal if RLS blocks anon client when Supabase Auth JWT / service role is unavailable
      return NextResponse.json({
        success: true,
        status,
        last_seen_at: nowIso,
        persisted: false,
      });
    }

    return NextResponse.json({ success: true, status, last_seen_at: nowIso, persisted: true });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to update presence.' },
      { status: 500 }
    );
  }
}
