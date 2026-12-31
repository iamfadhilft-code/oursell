import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext } from '@/lib/auth/connectSession';

export async function GET(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  try {
    if (ctx.session.sessionToken) {
      const { data: rpcRes, error: rpcErr } = await (ctx.supabase as any).rpc(
        'rpc_connect_list_staff_with_presence',
        { p_session_token: ctx.session.sessionToken }
      );
      if (!rpcErr && rpcRes?.success) {
        return NextResponse.json({
          success: true,
          currentStaffId: ctx.staffId,
          staff: rpcRes.staff || [],
        });
      }
    }

    let { data: staffRows, error } = await ctx.supabase
      .from('staff_records')
      .select('id, business_id, employee_id, name, email, role, avatar_url, outlet_id, is_active')
      .eq('business_id', ctx.businessId)
      .eq('is_active', true)
      .order('name', { ascending: true });

    if ((error || !staffRows || staffRows.length === 0) && ctx.session.sessionToken) {
      const { data: rpcData } = await (ctx.supabase as any).rpc('rpc_pos_manage_staff', {
        p_session_token: ctx.session.sessionToken,
        p_action: 'LIST',
      });
      if (rpcData?.success && Array.isArray(rpcData.staffList)) {
        staffRows = rpcData.staffList
          .filter((s: any) => s.isActive !== false)
          .map((s: any) => ({
            id: s.id,
            business_id: ctx.businessId,
            employee_id: s.employeeId,
            name: s.name,
            email: s.email,
            role: s.role,
            avatar_url: s.avatarUrl || null,
            outlet_id: s.outletId || null,
            is_active: s.isActive !== false,
          }));
        error = null;
      }
    }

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
