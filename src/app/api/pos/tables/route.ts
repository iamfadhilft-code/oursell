import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { requireStoreSession } from '@/lib/auth/serverSession';

export async function GET(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request);
    if (!guard.authorized || !guard.session) return guard.response!;

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_pos_manage_tables', {
      p_session_token: guard.session.sessionToken,
      p_action: 'LIST',
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json(data);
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
