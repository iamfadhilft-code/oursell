import { NextRequest, NextResponse } from 'next/server';
import {
  createSupabaseClientWithAccessToken,
  createSupabaseServerClient,
  getSupabaseServerClient,
} from '@/lib/supabase/server';
import { extractBearerToken, requireStoreSession } from '@/lib/auth/serverSession';

export async function GET(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request, {
      permissions: ['manage_tables', 'generate_table_qr'],
    });
    if (!guard.authorized || !guard.session) return guard.response!;

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    if (guard.session.sessionToken) {
      const { data, error } = await (supabase as any).rpc('rpc_pos_manage_tables', {
        p_session_token: guard.session.sessionToken,
        p_action: 'LIST',
      });

      if (!error && data?.success) {
        return NextResponse.json(data);
      }
      if (error && !guard.session.userId) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }
      if (data && !data.success && !guard.session.userId) {
        return NextResponse.json(data, { status: 400 });
      }
    }

    // Authenticated Supabase Auth RLS fallback
    const businessId = guard.session.businessId;
    if (!businessId) {
      return NextResponse.json({ success: false, error: 'Missing store identity.' }, { status: 403 });
    }
    const bearerToken = extractBearerToken(request);
    const ssrClient = await createSupabaseServerClient();
    const userClient = (bearerToken ? createSupabaseClientWithAccessToken(bearerToken) : null) || ssrClient;
    if (!userClient) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const { data: rows, error: qErr } = await userClient
      .from('store_tables')
      .select('id, table_number, table_name, capacity, status, public_token, is_active')
      .eq('business_id', businessId)
      .eq('is_active', true)
      .order('table_number', { ascending: true });

    if (qErr) {
      return NextResponse.json({ success: false, error: qErr.message }, { status: 500 });
    }

    const tables = (rows || []).map((t: any) => ({
      id: t.id,
      tableNumber: t.table_number,
      tableName: t.table_name,
      capacity: t.capacity,
      status: t.status,
      publicToken: t.public_token,
      isActive: t.is_active,
      activeOrders: [],
    }));
    return NextResponse.json({ success: true, tables });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to fetch tables' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action = 'CREATE', tableId, tableNumber, tableName, capacity, status } = body;

    const guard = await requireStoreSession(request, {
      permissions: action === 'REGENERATE_QR' ? ['generate_table_qr', 'manage_tables'] : ['manage_tables'],
    });
    if (!guard.authorized || !guard.session) return guard.response!;

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_pos_manage_tables', {
      p_session_token: guard.session.sessionToken,
      p_action: action,
      p_table_id: tableId || null,
      p_table_number: tableNumber || null,
      p_table_name: tableName || null,
      p_capacity: capacity ?? 4,
      p_status: status || 'AVAILABLE',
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
      { success: false, error: err?.message || 'Failed to manage tables' },
      { status: 500 }
    );
  }
}
