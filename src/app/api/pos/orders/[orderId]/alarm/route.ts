import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { requireStoreSession } from '@/lib/auth/serverSession';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const { orderId } = await context.params;
    const guard = await requireStoreSession(request, {
      permissions: ['use_order_alarm'],
      requireEnterprisePlan: true,
    });
    if (!guard.authorized || !guard.session) return guard.response!;

    const body = await request.json().catch(() => ({}));
    const message = body?.message || 'Your order is ready!';

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_pos_trigger_order_alarm', {
      p_session_token: guard.session.sessionToken,
      p_order_id: orderId,
      p_message: message,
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
      { success: false, error: err?.message || 'Order alarm failed' },
      { status: 500 }
    );
  }
}
