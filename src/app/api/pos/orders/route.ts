import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { requireStoreSession } from '@/lib/auth/serverSession';
import { StaffPermission } from '@/types/pos';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const view = (searchParams.get('view') || 'ORDERS').toUpperCase();

    const permMap: Record<string, StaffPermission[]> = {
      ORDERS: ['view_orders', 'manage_orders', 'pos_billing'],
      PAY_ORDER: ['view_pay_order', 'process_payments', 'pos_billing'],
      HISTORY: ['view_order_history', 'view_orders', 'pos_billing'],
      ALARM: ['use_order_alarm'],
    };

    const guard = await requireStoreSession(request, {
      permissions: permMap[view] || ['view_orders'],
      requireEnterprisePlan: view === 'ALARM',
    });
    if (!guard.authorized || !guard.session) return guard.response!;

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_pos_get_orders', {
      p_session_token: guard.session.sessionToken,
      p_view: view,
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    if (!data?.success) {
      const status = data?.code === 'PLAN_UPGRADE_REQUIRED' ? 403 : 400;
      return NextResponse.json(data, { status });
    }

    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to fetch store orders' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const { orderId, targetStatus, notes } = body;

    const reqPerm: StaffPermission[] =
      targetStatus === 'COMPLETED' || targetStatus === 'READY_FOR_PAYMENT'
        ? ['complete_orders', 'manage_orders']
        : ['manage_orders'];

    const guard = await requireStoreSession(request, { permissions: reqPerm });
    if (!guard.authorized || !guard.session) return guard.response!;

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_pos_update_order_status', {
      p_session_token: guard.session.sessionToken,
      p_order_id: orderId,
      p_target_status: targetStatus,
      p_notes: notes || null,
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    if (!data?.success) {
      return NextResponse.json(data, { status: 400 });
    }

    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to update order status' },
      { status: 500 }
    );
  }
}
