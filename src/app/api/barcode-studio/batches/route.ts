import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { requireStoreSession } from '@/lib/auth/serverSession';

export async function GET(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request);
    if (!guard.authorized || !guard.session) return guard.response!;

    const { searchParams } = new URL(request.url);
    const limit = Math.min(200, Math.max(1, Number(searchParams.get('limit') || 60)));

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable.' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_barcode_print_batches_manage', {
      p_session_token: guard.session.sessionToken,
      p_action: 'LIST',
      p_payload: { limit },
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    if (!data?.success) {
      return NextResponse.json(data, { status: 401 });
    }
    return NextResponse.json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load print history.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request);
    if (!guard.authorized || !guard.session) return guard.response!;

    const body = await request.json();
    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable.' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_barcode_print_batches_manage', {
      p_session_token: guard.session.sessionToken,
      p_action: 'RECORD',
      p_payload: body,
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    if (!data?.success) {
      return NextResponse.json(data, { status: 400 });
    }
    return NextResponse.json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to record print batch.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request, { adminOnly: true });
    if (!guard.authorized || !guard.session) return guard.response!;

    const { searchParams } = new URL(request.url);
    const id = (searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json({ success: false, error: 'Batch ID is required.' }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable.' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_barcode_print_batches_manage', {
      p_session_token: guard.session.sessionToken,
      p_action: 'DELETE',
      p_batch_id: id,
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    if (!data?.success) {
      return NextResponse.json(data, { status: 400 });
    }
    return NextResponse.json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to delete batch.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
