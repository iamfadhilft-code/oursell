import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

const STORES_CACHE_TTL_MS = 30_000;
const storesCache = new Map<string, { ts: number; stores: any[] }>();

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') || '').trim();
    const category = (searchParams.get('category') || 'ALL').trim();
    const cacheKey = `${category.toLowerCase()}::${q.toLowerCase()}`;

    const cached = storesCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < STORES_CACHE_TTL_MS) {
      return NextResponse.json(
        { success: true, stores: cached.stores, cached: true },
        {
          headers: {
            'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
          },
        }
      );
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json(
        { success: false, stores: [], error: 'Database unavailable' },
        { status: 503 }
      );
    }

    const { data, error } = await (supabase as any).rpc('rpc_list_public_stores', {
      p_query: q,
      p_category: category,
    });

    if (error) {
      return NextResponse.json(
        { success: false, stores: [], error: error.message },
        { status: 500 }
      );
    }

    const stores = (Array.isArray(data) ? data : []).map((row: any) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      logoUrl: row.logo_url || '',
      coverImageUrl: row.cover_image_url || '',
      category: row.business_category || 'Supermarket',
      storeType: row.store_type === 'FOOD' ? 'FOOD' : 'RETAIL',
      shortDescription: row.short_description || '',
      currency: row.currency || '₹',
      publicQrToken: row.public_qr_token || '',
    }));

    storesCache.set(cacheKey, { ts: Date.now(), stores });

    return NextResponse.json(
      { success: true, stores },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, stores: [], error: err?.message || 'Failed to load public stores' },
      { status: 500 }
    );
  }
}
