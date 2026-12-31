import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { requireStoreSession } from '@/lib/auth/serverSession';

export async function GET(
  request: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const guard = await requireStoreSession(request);
    if (!guard.authorized || !guard.session) return guard.response!;

    const { id } = await ctx.params;
    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable.' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_barcode_print_batches_manage', {
      p_session_token: guard.session.sessionToken,
      p_action: 'GET',
      p_batch_id: id,
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    if (!data?.success) {
      return NextResponse.json(data, { status: 404 });
    }
    return NextResponse.json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load batch.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

/**
 * Checks whether any product in the historical batch changed (name, price, barcode, SKU, or deleted).
 */
export async function POST(
  request: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  try {
    const guard = await requireStoreSession(request);
    if (!guard.authorized || !guard.session) return guard.response!;

    const { id } = await ctx.params;
    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable.' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_barcode_print_batches_manage', {
      p_session_token: guard.session.sessionToken,
      p_action: 'CHECK_CHANGES',
      p_batch_id: id,
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    if (!data?.success) {
      return NextResponse.json(data, { status: 404 });
    }
    return NextResponse.json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to compare batch against live inventory.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
