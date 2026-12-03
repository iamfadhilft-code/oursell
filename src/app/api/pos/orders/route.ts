import { NextRequest, NextResponse } from 'next/server';
import {
  createSupabaseClientWithAccessToken,
  createSupabaseServerClient,
  getSupabaseServerClient,
} from '@/lib/supabase/server';
import { extractBearerToken, requireStoreSession } from '@/lib/auth/serverSession';
import { StaffPermission } from '@/types/pos';

function matchesOrderView(row: any, view: string): boolean {
  const status = String(row.order_status || '').toUpperCase();
  const payMode = String(row.payment_mode || '').toUpperCase();
  const payStatus = String(row.payment_status || '').toUpperCase();

  if (view === 'HISTORY') {
    return status === 'COMPLETED' || status === 'CANCELLED';
  }
  if (view === 'PAY_ORDER') {
    return (
      payStatus === 'UNPAID' &&
      ((payMode === 'BEFORE_PAY' && status === 'PENDING_PAYMENT') ||
        (payMode === 'AFTER_PAY' &&
          ['READY_FOR_PAYMENT', 'PENDING', 'PREPARING', 'READY'].includes(status)))
    );
  }
  if (view === 'ALARM') {
    return status !== 'COMPLETED' && status !== 'CANCELLED';
  }
  // ORDERS
  return (
    (payMode === 'AFTER_PAY' && ['PENDING', 'PREPARING', 'READY'].includes(status)) ||
    (payMode === 'BEFORE_PAY' &&
      payStatus === 'PAID' &&
      ['PAID', 'PREPARING', 'READY'].includes(status))
  );
}

function mapOrderRow(row: any) {
  const items = Array.isArray(row.customer_order_items)
    ? [...row.customer_order_items]
        .sort((a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime())
        .map((oi: any) => ({
          id: oi.id,
          productId: oi.product_id,
          title: oi.product_title,
          image: oi.product_image,
          barcode: oi.barcode,
          quantity: oi.quantity,
          unitPrice: oi.unit_price,
          discount: oi.discount,
          taxRate: oi.tax_rate,
          lineTotal: oi.line_total,
          addedBy: oi.added_by,
        }))
    : [];

  const payments = Array.isArray(row.order_payments)
    ? [...row.order_payments]
        .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
        .map((op: any) => ({
          id: op.id,
          paymentMethod: op.payment_method,
          amount: op.amount,
          cashTendered: op.cash_tendered,
          changeDue: op.change_due,
          referenceId: op.reference_id,
          status: op.status,
          processedBy: op.processed_by,
          createdAt: op.created_at,
        }))
    : [];

  const alarms = Array.isArray(row.order_alarms)
    ? [...row.order_alarms]
        .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
        .map((oa: any) => ({
          id: oa.id,
          message: oa.message,
          deliveryStatus: oa.delivery_status,
          triggeredBy: oa.triggered_by,
          createdAt: oa.created_at,
        }))
    : [];

  const statusHistory = Array.isArray(row.order_status_history)
    ? [...row.order_status_history]
        .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
        .map((sh: any) => ({
          id: sh.id,
          fromStatus: sh.from_status,
          toStatus: sh.to_status,
          fromPaymentStatus: sh.from_payment_status,
          toPaymentStatus: sh.to_payment_status,
          actor: sh.actor,
          actorRole: sh.actor_role,
          notes: sh.notes,
          createdAt: sh.created_at,
        }))
    : [];

  return {
    id: row.id,
    orderNumber: row.order_number,
    storeCategory: row.store_category,
    orderChannel: row.order_channel,
    tableId: row.table_id,
    tableNumber: row.table_number,
    fulfilmentMethod: row.fulfilment_method,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    paymentMode: row.payment_mode,
    paymentStatus: row.payment_status,
    orderStatus: row.order_status,
    subtotal: row.subtotal,
    discountAmount: row.discount_amount,
    taxAmount: row.tax_amount,
    grandTotal: row.grand_total,
    appliedPromoCode: row.applied_promo_code,
    notes: row.notes,
    paidAt: row.paid_at,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    items,
    payments,
    alarms,
    statusHistory,
  };
}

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

    if (guard.session.sessionToken) {
      const { data, error } = await (supabase as any).rpc('rpc_pos_get_orders', {
        p_session_token: guard.session.sessionToken,
        p_view: view,
      });

      if (!error && data?.success) {
        return NextResponse.json(data);
      }
      if (!error && data && !data.success && data.code === 'PLAN_UPGRADE_REQUIRED') {
        return NextResponse.json(data, { status: 403 });
      }
      if (error && !guard.session.userId) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }
      if (data && !data.success && !guard.session.userId) {
        return NextResponse.json(data, { status: 400 });
      }
    }

    // Authenticated Supabase Auth RLS path (uses user JWT; never bypasses RLS)
    const businessId = guard.session.businessId;
    if (!businessId) {
      return NextResponse.json(
        { success: false, error: 'Store identity missing for authenticated session.' },
        { status: 403 }
      );
    }

    const bearerToken = extractBearerToken(request);
    const ssrClient = await createSupabaseServerClient();
    const userClient = (bearerToken ? createSupabaseClientWithAccessToken(bearerToken) : null) || ssrClient;
    if (!userClient) {
      return NextResponse.json(
        { success: false, error: 'Authentication required. Please log in to your store.' },
        { status: 401 }
      );
    }

    let query = userClient
      .from('customer_orders')
      .select(`
        id, order_number, store_category, order_channel, table_id, table_number,
        fulfilment_method, customer_name, customer_phone, payment_mode, payment_status,
        order_status, subtotal, discount_amount, tax_amount, grand_total,
        applied_promo_code, notes, paid_at, completed_at, created_at,
        customer_order_items (
          id, product_id, product_title, product_image, barcode,
          quantity, unit_price, discount, tax_rate, line_total, added_by, created_at
        ),
        order_payments (
          id, payment_method, amount, cash_tendered, change_due,
          reference_id, status, processed_by, created_at
        ),
        order_alarms (
          id, message, delivery_status, triggered_by, created_at
        ),
        order_status_history (
          id, from_status, to_status, from_payment_status, to_payment_status,
          actor, actor_role, notes, created_at
        )
      `)
      .eq('business_id', businessId)
      .order('created_at', { ascending: false });

    if (view === 'HISTORY') {
      query = query.in('order_status', ['COMPLETED', 'CANCELLED']);
    }

    const { data: rows, error: queryErr } = await query;
    if (queryErr) {
      return NextResponse.json({ success: false, error: queryErr.message }, { status: 500 });
    }

    const orders = (rows || []).filter((r) => matchesOrderView(r, view)).map(mapOrderRow);
    return NextResponse.json({ success: true, orders });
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
