import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ storeSlug: string }> }
) {
  try {
    const { storeSlug } = await context.params;
    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ found: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_get_public_storefront', {
      p_store_slug: storeSlug,
    });

    if (error) {
      return NextResponse.json({ found: false, error: error.message }, { status: 500 });
    }

    if (!data?.found) {
      return NextResponse.json(
        { found: false, error: data?.error || 'Store not found' },
        { status: 404 }
      );
    }

    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { found: false, error: err?.message || 'Failed to load storefront' },
      { status: 500 }
    );
  }
}
