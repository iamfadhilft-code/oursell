import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { requireStoreSession } from '@/lib/auth/serverSession';

export async function GET(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request);
    if (!guard.authorized || !guard.session) return guard.response!;

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable.' }, { status: 503 });
    }

    if (guard.session.sessionToken) {
      const { data, error } = await (supabase as any).rpc('rpc_barcode_studio_dashboard', {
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

    // Authenticated direct table fallback when using Supabase Auth JWT without staff session token
    const businessId = guard.session.businessId;
    if (!businessId) {
      return NextResponse.json({ success: false, error: 'Store identity unavailable.' }, { status: 403 });
    }

    const [bizRes, batchesRes, logsRes, tplRes, prodsRes] = await Promise.all([
      supabase.from('businesses').select('id, slug, name, currency').eq('id', businessId).maybeSingle(),
      (supabase as any)
        .from('barcode_print_batches')
        .select('*')
        .eq('business_id', businessId)
        .order('created_at', { ascending: false })
        .limit(8),
      supabase
        .from('barcode_print_logs')
        .select('*')
        .eq('business_id', businessId)
        .order('printed_at', { ascending: false })
        .limit(12),
      (supabase as any)
        .from('barcode_templates')
        .select('*')
        .eq('business_id', businessId)
        .order('is_default', { ascending: false })
        .order('is_system', { ascending: false })
        .order('updated_at', { ascending: false }),
      supabase.from('products').select('id, barcode, is_active').eq('business_id', businessId).eq('is_active', true),
    ]);

    const batches = (batchesRes.data || []) as any[];
    const logs = (logsRes.data || []) as any[];
    const prods = (prodsRes.data || []) as any[];
    const templates = (tplRes.data || []) as any[];

    const totalBatchLabels = batches
      .filter((b) => b.status === 'COMPLETED' && b.export_type !== 'TEST_PRINT')
      .reduce((s, b) => s + Number(b.total_labels || 0), 0);
    const legacyLabels = logs
      .filter((l) => !l.batch_id)
      .reduce((s, l) => s + Number(l.label_count || 0), 0);

    return NextResponse.json({
      success: true,
      store: {
        id: bizRes.data?.id || businessId,
        slug: bizRes.data?.slug || guard.session.storeSlug,
        name: bizRes.data?.name || guard.session.storeName,
        currency: bizRes.data?.currency || guard.session.currency || '₹',
      },
      stats: {
        totalLabelsGenerated: totalBatchLabels + legacyLabels,
        totalBatches: batches.length,
        totalProducts: prods.length,
        productsWithBarcode: prods.filter((p) => Boolean(p.barcode && String(p.barcode).trim())).length,
        productsMissingBarcode: prods.filter((p) => !p.barcode || !String(p.barcode).trim()).length,
        templateCount: templates.length,
      },
      recentBatches: batches.map((b) => ({
        id: b.id,
        businessId: b.business_id,
        batchName: b.batch_name,
        formatType: b.format_type,
        paperDimensions: b.paper_dimensions,
        exportType: b.export_type,
        totalLabels: b.total_labels,
        totalProducts: b.total_products,
        estimatedPages: b.estimated_pages,
        templateId: b.template_id,
        templateName: b.template_name,
        settings: b.settings,
        itemsSnapshot: b.items_snapshot,
        status: b.status,
        generatedByName: b.generated_by_name || 'Staff',
        createdAt: b.created_at,
      })),
      recentLogs: logs.map((l) => ({
        id: l.id,
        batchId: l.batch_id,
        productId: l.product_id,
        productName: l.product_name,
        barcodeValue: l.barcode_value,
        labelCount: l.label_count,
        labelSize: l.label_size,
        exportType: l.export_type || 'PRINT',
        paperFormat: l.paper_format || 'THERMAL_ROLL',
        dimensionsLabel: l.dimensions_label || l.label_size,
        printedBy: l.user_name || l.printed_by || 'Staff',
        printedAt: l.printed_at,
      })),
      templates: templates.map((t) => ({
        id: t.id,
        businessId: t.business_id,
        name: t.name,
        description: t.description,
        formatType: t.format_type,
        isDefault: Boolean(t.is_default),
        isSystem: Boolean(t.is_system),
        config: t.config,
        createdByName: t.created_by_name || 'System',
        createdAt: t.created_at,
        updatedAt: t.updated_at,
      })),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load Barcode Studio dashboard.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
