import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { requireStoreSession } from '@/lib/auth/serverSession';
import { StudioBarcodeFormat, validateBarcodeStrict } from '@/utils/barcodeUtils';

export async function GET(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request);
    if (!guard.authorized || !guard.session) return guard.response!;

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable.' }, { status: 503 });
    }

    if (guard.session.sessionToken) {
      const { data, error } = await (supabase as any).rpc('rpc_barcode_studio_products', {
        p_session_token: guard.session.sessionToken,
      });

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }
      if (!data?.success) {
        return NextResponse.json(data, { status: 401 });
      }
      return NextResponse.json(data);
    }

    const businessId = guard.session.businessId;
    if (!businessId) {
      return NextResponse.json({ success: false, error: 'Store identity unavailable.' }, { status: 403 });
    }

    const [prodRes, barRes] = await Promise.all([
      supabase
        .from('products')
        .select('id, title, sku, barcode, category_name, brand_name, unit, selling_price, mrp, stock, is_active, updated_at')
        .eq('business_id', businessId)
        .order('title', { ascending: true }),
      supabase
        .from('barcode_records')
        .select('product_id, barcode_value, barcode_type, updated_at')
        .eq('business_id', businessId)
        .order('updated_at', { ascending: false }),
    ]);

    if (prodRes.error) {
      return NextResponse.json({ success: false, error: prodRes.error.message }, { status: 500 });
    }

    const typeByProduct = new Map<string, string>();
    const typeByCode = new Map<string, string>();
    for (const rec of barRes.data || []) {
      if (rec.product_id && !typeByProduct.has(rec.product_id)) {
        typeByProduct.set(rec.product_id, rec.barcode_type);
      }
      if (rec.barcode_value && !typeByCode.has(rec.barcode_value)) {
        typeByCode.set(rec.barcode_value, rec.barcode_type);
      }
    }

    const products = (prodRes.data || []).map((p: any) => ({
      id: p.id,
      title: p.title,
      sku: p.sku,
      barcode: p.barcode || '',
      barcodeType: typeByProduct.get(p.id) || (p.barcode ? typeByCode.get(p.barcode) : null) || null,
      category: (p.category_name || '').trim() || 'General',
      brand: (p.brand_name || '').trim(),
      unit: p.unit || 'Pcs',
      sellingPrice: Number(p.selling_price || 0),
      mrp: Number(p.mrp ?? p.selling_price ?? 0),
      stock: Number(p.stock || 0),
      isActive: Boolean(p.is_active),
      updatedAt: p.updated_at,
    }));

    const categories = Array.from(new Set(products.map((p) => p.category))).sort();
    const brands = Array.from(new Set(products.map((p) => p.brand).filter(Boolean))).sort();

    return NextResponse.json({ success: true, products, categories, brands });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load inventory products.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

/**
 * Explicit single-product barcode assignment. Never modifies stock or price.
 */
export async function POST(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request, {
      permissions: ['manage_barcode_products', 'manage_inventory', 'inventory_edit'],
    });
    if (!guard.authorized || !guard.session) return guard.response!;

    const body = await request.json();
    const productId = String(body?.productId || '').trim();
    const barcodeValue = String(body?.barcodeValue || '').trim();
    const barcodeType = String(body?.barcodeType || '').trim().toUpperCase() as StudioBarcodeFormat;

    if (!productId || !barcodeValue || !['EAN13', 'EAN8', 'UPCA', 'CODE128', 'CODE39'].includes(barcodeType)) {
      return NextResponse.json(
        { success: false, error: 'Valid productId, barcodeValue, and barcodeType are required.' },
        { status: 400 }
      );
    }

    // Strict server-side standard check before writing to DB
    const validation = validateBarcodeStrict(barcodeType, barcodeValue);
    if (!validation.valid) {
      return NextResponse.json(
        { success: false, error: validation.error || `Invalid ${barcodeType} barcode value.` },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable.' }, { status: 503 });
    }

    if (!guard.session.sessionToken) {
      return NextResponse.json({ success: false, error: 'Active store session required.' }, { status: 401 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_barcode_assign_product_code', {
      p_session_token: guard.session.sessionToken,
      p_product_id: productId,
      p_barcode_value: validation.normalized,
      p_barcode_type: barcodeType,
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    if (!data?.success) {
      return NextResponse.json(data, { status: 400 });
    }
    return NextResponse.json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update product barcode.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
