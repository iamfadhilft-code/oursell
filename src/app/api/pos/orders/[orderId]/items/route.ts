import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { requireStoreSession } from '@/lib/auth/serverSession';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  try {
    const { orderId } = await context.params;
    const body = await request.json();
    const { action, productId, quantity, itemId } = body;

    const guard = await requireStoreSession(request, {
      permissions: action === 'REMOVE' ? ['manage_orders'] : ['process_payments', 'manage_orders', 'pos_billing'],
    });
    if (!guard.authorized || !guard.session) return guard.response!;

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_pos_modify_order_items', {
      p_session_token: guard.session.sessionToken,
      p_order_id: orderId,
      p_action: action,
      p_product_id: productId || null,
      p_quantity: quantity ?? 1,
      p_item_id: itemId || null,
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
      { success: false, error: err?.message || 'Failed to modify order items' },
      { status: 500 }
    );
  }
}
