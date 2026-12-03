import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext } from '@/lib/auth/connectSession';

export async function GET(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  try {
    const { data: staffRows, error } = await ctx.supabase
      .from('staff_records')
      .select('id, business_id, employee_id, name, email, role, avatar_url, outlet_id, is_active')
      .eq('business_id', ctx.businessId)
      .eq('is_active', true)
      .order('name', { ascending: true });

    if (error) throw error;

    const { data: presenceRows } = await ctx.supabase
      .from('user_presence')
      .select('staff_id, status, last_seen_at')
      .eq('business_id', ctx.businessId);

    const presenceMap = new Map(
      (presenceRows || []).map((p) => [
        p.staff_id,
        { status: p.status, last_seen_at: p.last_seen_at },
      ])
    );

    const nowMs = Date.now();
    const staff = (staffRows || []).map((s) => {
      const p = presenceMap.get(s.id);
      const isStale = p ? nowMs - new Date(p.last_seen_at).getTime() > 90_000 : true;
      return {
        ...s,
        presence: p
          ? {
              status: isStale && p.status === 'online' ? 'offline' : p.status,
              last_seen_at: p.last_seen_at,
            }
          : { status: 'offline', last_seen_at: new Date(0).toISOString() },
      };
    });

    return NextResponse.json({
      success: true,
      currentStaffId: ctx.staffId,
      staff,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to load staff directory.' },
      { status: 500 }
    );
  }
}
