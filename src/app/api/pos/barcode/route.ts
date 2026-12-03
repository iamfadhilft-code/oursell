import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { requireStoreSession } from '@/lib/auth/serverSession';

async function fetchExternalProductLookup(barcode: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(
      `https://world.openfoodfacts.org/api/v0/product/${encodeURIComponent(barcode)}.json`,
      { signal: controller.signal, cache: 'no-store' }
    );
    if (!res.ok) return null;
    const json = await res.json();
    if (json?.status !== 1 || !json?.product) return null;

    const p = json.product;
    const name = p.product_name || p.product_name_en || p.generic_name || '';
    if (!name) return null;

    return {
      source: 'OpenFoodFacts',
      title: String(name).trim(),
      brand: p.brands ? String(p.brands).split(',')[0].trim() : '',
      category: p.categories_tags?.[0]
        ? String(p.categories_tags[0]).replace(/^en:/, '').replace(/-/g, ' ')
        : 'Grocery',
      unit: p.quantity ? String(p.quantity) : 'Pcs',
      image: p.image_front_small_url || p.image_url || '',
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function GET(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request);
    if (!guard.authorized || !guard.session) return guard.response!;

    const { searchParams } = new URL(request.url);
    const barcode = (searchParams.get('barcode') || '').trim();
    if (!barcode) {
      return NextResponse.json({ success: false, error: 'Barcode parameter is required' }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_pos_barcode_product', {
      p_session_token: guard.session.sessionToken,
      p_action: 'LOOKUP',
      p_barcode: barcode,
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    if (data?.found && data?.product) {
      return NextResponse.json({
        success: true,
        found: true,
        product: data.product,
        externalMetadata: null,
      });
    }

    // Query external catalog ONLY for genuine public product metadata; returns null if unavailable
    const externalMetadata = await fetchExternalProductLookup(barcode);

    return NextResponse.json({
      success: true,
      found: false,
      product: null,
      externalMetadata,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Barcode lookup failed' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request, {
      permissions: ['manage_barcode_products', 'manage_inventory', 'inventory_edit'],
    });
    if (!guard.authorized || !guard.session) return guard.response!;

    const body = await request.json();
    const { barcode, product } = body;

    if (!barcode || !product?.title) {
      return NextResponse.json(
        { success: false, error: 'Barcode and product title are required.' },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_pos_barcode_product', {
      p_session_token: guard.session.sessionToken,
      p_action: 'REGISTER',
      p_barcode: String(barcode).trim(),
      p_product: product,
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
      { success: false, error: err?.message || 'Product registration failed' },
      { status: 500 }
    );
  }
}
