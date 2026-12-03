import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ storeSlug: string }> }
) {
  try {
    const { storeSlug } = await context.params;
    const body = await request.json();
    const {
      items,
      tableId,
      tableToken,
      fulfilmentMethod,
      customerName,
      customerPhone,
      promoCode,
      notes,
      orderChannel,
    } = body;

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    // Validate table availability when a table is manually selected (non-QR)
    if (tableId && !tableToken) {
      const { data: sfData } = await (supabase as any).rpc('rpc_get_public_storefront', {
        p_store_slug: storeSlug,
      });
      const sfTables = Array.isArray(sfData?.tables) ? sfData.tables : [];
      const matched = sfTables.find((t: any) => t.id === tableId);
      if (!matched) {
        return NextResponse.json(
          { success: false, error: 'Selected table was not found for this store.' },
          { status: 400 }
        );
      }
      if (String(matched.status || '').toUpperCase() !== 'AVAILABLE') {
        return NextResponse.json(
          {
            success: false,
            error: `Table ${matched.tableNumber} is no longer available. Please select another table.`,
          },
          { status: 409 }
        );
      }
    }

    const { data, error } = await (supabase as any).rpc('rpc_create_customer_order', {
      p_store_slug: storeSlug,
      p_items: items || [],
      p_table_id: tableId || null,
      p_table_token: tableToken || null,
      p_fulfilment_method: fulfilmentMethod || 'DINE_IN',
      p_customer_name: customerName || null,
      p_customer_phone: customerPhone || null,
      p_promo_code: promoCode || null,
      p_notes: notes || null,
      p_order_channel: orderChannel || (tableToken ? 'TABLE_QR' : 'STOREFRONT'),
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    if (!data?.success) {
      return NextResponse.json(
        { success: false, error: data?.error || 'Order placement failed' },
        { status: 400 }
      );
    }

    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to place order' },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const orderId = searchParams.get('orderId') || '';
    const token = searchParams.get('token') || '';

    if (!orderId || !token) {
      return NextResponse.json(
        { found: false, error: 'orderId and token are required' },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ found: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_get_guest_order', {
      p_order_id: orderId,
      p_guest_token: token,
    });

    if (error) {
      return NextResponse.json({ found: false, error: error.message }, { status: 500 });
    }

    if (!data?.found) {
      return NextResponse.json({ found: false, error: 'Order not found' }, { status: 404 });
    }

    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { found: false, error: err?.message || 'Failed to fetch order status' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const { orderId, token, alarmId, pushSubscription } = body;

    if (!orderId || !token) {
      return NextResponse.json(
        { success: false, error: 'orderId and token are required' },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    if (alarmId) {
      const { data, error } = await (supabase as any).rpc('rpc_acknowledge_order_alarm', {
        p_order_id: orderId,
        p_guest_token: token,
        p_alarm_id: alarmId,
      });
      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }
      return NextResponse.json({ success: Boolean(data) });
    }

    if (pushSubscription) {
      const { data, error } = await (supabase as any).rpc('rpc_save_guest_push_subscription', {
        p_order_id: orderId,
        p_guest_token: token,
        p_subscription: pushSubscription,
      });
      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }
      return NextResponse.json({ success: Boolean(data) });
    }

    return NextResponse.json({ success: false, error: 'Unsupported guest update action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Guest order update failed' },
      { status: 500 }
    );
  }
}
