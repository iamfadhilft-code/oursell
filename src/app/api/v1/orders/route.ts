import { NextRequest, NextResponse } from 'next/server';
import { verifyEnterpriseApiKey } from '@/lib/auth/enterpriseAuth';

export async function GET(request: NextRequest) {
  const startTime = Date.now();
  const auth = await verifyEnterpriseApiKey(request);
  if (!auth.authorized) return auth.response;

  const { data: invoices, error } = await auth.supabase
    .from('invoices')
    .select('id, invoice_number, created_at, customer_name, customer_phone, subtotal, discount_amount, tax_amount, grand_total, payment_method, payment_status, order_status, cashier_name')
    .eq('business_id', auth.businessId)
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    status: 'success',
    timestamp: new Date().toISOString(),
    latency_ms: Date.now() - startTime,
    store_id: auth.storeSlug,
    endpoint: '/api/v1/orders',
    total_count: (invoices || []).length,
    data: invoices || [],
  });
}
