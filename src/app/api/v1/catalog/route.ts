import { NextRequest, NextResponse } from 'next/server';
import { verifyEnterpriseApiKey } from '@/lib/auth/enterpriseAuth';

export async function GET(request: NextRequest) {
  const startTime = Date.now();
  const auth = await verifyEnterpriseApiKey(request);
  if (!auth.authorized) return auth.response;

  const { data: products, error } = await auth.supabase
    .from('products')
    .select('id, title, sku, barcode, selling_price, cost_price, mrp, tax_rate, stock, category_name, unit, image_url, is_active, updated_at')
    .eq('business_id', auth.businessId)
    .order('title', { ascending: true })
    .limit(500);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    status: 'success',
    timestamp: new Date().toISOString(),
    latency_ms: Date.now() - startTime,
    store_id: auth.storeSlug,
    endpoint: '/api/v1/catalog',
    total_count: (products || []).length,
    data: products || [],
  });
}
