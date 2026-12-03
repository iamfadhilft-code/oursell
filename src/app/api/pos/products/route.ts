import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { requireStoreSession } from '@/lib/auth/serverSession';

export async function GET(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request);
    if (!guard.authorized || !guard.session) return guard.response!;

    if (!guard.session.sessionToken) {
      return NextResponse.json({ success: true, isLocalOnly: true, products: [] });
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_pos_barcode_product', {
      p_session_token: guard.session.sessionToken,
      p_action: 'LIST',
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to list products' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action = 'UPSERT', product, productId, stockDelta = 0, movementType = 'RESTOCK', notes } = body;

    const guard = await requireStoreSession(request, {
      permissions: ['manage_inventory', 'inventory_edit', 'manage_store_customization', 'manage_barcode_products'],
    });
    if (!guard.authorized || !guard.session) return guard.response!;

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_pos_manage_product', {
      p_session_token: guard.session.sessionToken,
      p_action: action,
      p_product: product || null,
      p_product_id: productId || null,
      p_stock_delta: stockDelta,
      p_movement_type: movementType,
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
      { success: false, error: err?.message || 'Product update failed' },
      { status: 500 }
    );
  }
}
