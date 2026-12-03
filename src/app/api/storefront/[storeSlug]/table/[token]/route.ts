import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ storeSlug: string; token: string }> }
) {
  try {
    const { storeSlug, token } = await context.params;
    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ valid: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_resolve_table_qr', {
      p_store_slug: storeSlug,
      p_table_token: token,
    });

    if (error) {
      return NextResponse.json({ valid: false, error: error.message }, { status: 500 });
    }

    if (!data?.valid) {
      return NextResponse.json(
        { valid: false, error: data?.error || 'Invalid table QR code' },
        { status: 404 }
      );
    }

    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { valid: false, error: err?.message || 'Table QR verification failed' },
      { status: 500 }
    );
  }
}
