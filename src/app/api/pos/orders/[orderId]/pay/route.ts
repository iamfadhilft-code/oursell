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
      permissions: ['process_payments', 'pos_billing'],
    });
    if (!guard.authorized || !guard.session) return guard.response!;

    const body = await request.json();
    const {
      paymentMethod = 'CASH',
      cashTendered,
      discountAmount = 0,
      referenceId,
      splitDetails,
      idempotencyKey,
    } = body;

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_pos_process_order_payment', {
      p_session_token: guard.session.sessionToken,
      p_order_id: orderId,
      p_payment_method: paymentMethod,
      p_cash_tendered: cashTendered ?? null,
      p_discount_amount: discountAmount ?? 0,
      p_reference_id: referenceId || null,
      p_split_details: splitDetails || null,
      p_idempotency_key: idempotencyKey || null,
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    if (!data?.success) {
      const status =
        data?.code === 'ALREADY_PAID' || data?.code === 'DUPLICATE_PAYMENT' ? 409 : 400;
      return NextResponse.json(data, { status });
    }

    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Payment processing failed' },
      { status: 500 }
    );
  }
}
