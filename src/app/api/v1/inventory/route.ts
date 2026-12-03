import { NextRequest, NextResponse } from 'next/server';
import { verifyEnterpriseApiKey } from '@/lib/auth/enterpriseAuth';

export async function GET(request: NextRequest) {
  const startTime = Date.now();
  const auth = await verifyEnterpriseApiKey(request);
  if (!auth.authorized) return auth.response;

  const { data: products, error } = await auth.supabase
    .from('products')
    .select('id, sku, barcode, title, stock, low_stock_threshold, updated_at')
    .eq('business_id', auth.businessId)
    .eq('is_active', true)
    .order('stock', { ascending: true })
    .limit(500);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const inventory = (products || []).map((p) => ({
    id: p.id,
    sku: p.sku,
    barcode: p.barcode,
    name: p.title,
    stock_on_hand: p.stock,
    reorder_level: p.low_stock_threshold ?? 10,
    status: p.stock <= 0 ? 'OUT_OF_STOCK' : p.stock <= (p.low_stock_threshold ?? 10) ? 'LOW_STOCK' : 'OPTIMAL',
    updated_at: p.updated_at,
  }));

  return NextResponse.json({
    status: 'success',
    timestamp: new Date().toISOString(),
    latency_ms: Date.now() - startTime,
    store_id: auth.storeSlug,
    endpoint: '/api/v1/inventory',
    total_items: inventory.length,
    data: inventory,
  });
}
