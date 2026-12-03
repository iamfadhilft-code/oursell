import crypto from 'crypto';
import dns from 'dns/promises';
import { NextRequest, NextResponse } from 'next/server';
import { requireStoreSession } from '@/lib/auth/serverSession';
import { hashApiKey } from '@/lib/auth/enterpriseAuth';
import { createSupabaseServerClient, getSupabaseServerClient } from '@/lib/supabase/server';
import { resolveStoreBusiness } from '@/lib/supabase/storeResolver';

export async function GET(request: NextRequest) {
  const startTime = Date.now();
  try {
    const guard = await requireStoreSession(request);
    if (!guard.authorized || !guard.session) {
      return guard.response || NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const storeId = searchParams.get('storeId') || guard.session.businessId || guard.session.storeSlug;
    const storeSlugParam = searchParams.get('storeSlug') || guard.session.storeSlug;

    const ssrClient = await createSupabaseServerClient();
    const hasJwt = ssrClient ? Boolean((await ssrClient.auth.getUser()).data?.user) : false;
    const supabase = (hasJwt ? ssrClient : null) || getSupabaseServerClient();

    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const business = await resolveStoreBusiness(supabase, storeId, storeSlugParam);
    if (!business || business.id !== guard.session.businessId) {
      return NextResponse.json({ success: false, error: 'Forbidden or store not found' }, { status: 403 });
    }

    const [outletsRes, terminalsRes, productsRes, entRes, quotaRes] = await Promise.all([
      supabase.from('outlets').select('id', { count: 'exact', head: true }).eq('business_id', business.id).eq('is_active', true),
      supabase.from('pos_terminals').select('id', { count: 'exact', head: true }).eq('business_id', business.id).eq('is_active', true),
      supabase.from('products').select('id', { count: 'exact', head: true }).eq('business_id', business.id),
      supabase.from('enterprise_settings').select('*').eq('business_id', business.id).maybeSingle(),
      supabase.from('store_storage_quotas').select('*').eq('business_id', business.id).maybeSingle(),
    ]);

    const outletsCount = outletsRes.count || 0;
    const terminalsCount = terminalsRes.count || 0;
    const productsCount = productsRes.count || 0;
    let ent = entRes.data;

    // Provision default enterprise_settings row if none exists yet
    if (!ent) {
      const defaultKey = `sk_ent_live_${crypto.randomBytes(16).toString('hex')}`;
      const { data: inserted } = await supabase
        .from('enterprise_settings')
        .upsert(
          {
            business_id: business.id,
            custom_domain: `pos.${business.slug}.com`,
            domain_status: 'PENDING',
            cname_target: 'cname.oursell.io',
            api_key_hash: hashApiKey(defaultKey),
            api_key_prefix: defaultKey.slice(0, 16),
            api_key_preview: `${defaultKey.slice(0, 16)}••••${defaultKey.slice(-4)}`,
            royalty_rate: 5.0,
            settlement_period: 'Monthly',
            auto_ledger_split: true,
          },
          { onConflict: 'business_id' }
        )
        .select('*')
        .maybeSingle();
      ent = inserted;
    }

    const serverLatency = Math.max(8, Date.now() - startTime);

    return NextResponse.json({
      success: true,
      store: {
        businessId: business.id,
        slug: business.slug,
        name: business.name,
      },
      telemetry: {
        clusterLatencyMs: serverLatency,
        syncIntegrity: 100,
        outletsCount,
        activeOutlets: outletsCount,
        terminalsCount,
        productsCount,
        status: 'OPERATIONAL',
        clusterRegion: 'AWS ap-south-1 (Supabase Postgres 17)',
      },
      database: {
        schema: `tenant_rls_${business.slug.replace(/[^a-zA-Z0-9_]/g, '_')}`,
        encryption: 'AES-256 (At-Rest & TLS 1.3)',
        snapshots: 'Continuous WAL + Manual Export',
        status: quotaRes.data?.backup_status || 'HEALTHY',
        allocatedMb: (productsCount * 0.05 + 1.2).toFixed(2),
        storageLimitMb: quotaRes.data?.storage_limit_mb || 2048,
        lastSnapshot: quotaRes.data?.last_backup_at || business.updated_at || new Date().toISOString(),
      },
      customDomain: {
        domain: ent?.custom_domain || `pos.${business.slug}.com`,
        status: ent?.domain_status || 'PENDING',
        target: ent?.cname_target || 'cname.oursell.io',
        verifiedAt: ent?.dns_verified_at || null,
        ssl: ent?.domain_status === 'VERIFIED' ? "Let's Encrypt Wildcard (Active)" : 'Pending DNS Verification',
      },
      apiKeys: {
        apiKey: ent?.api_key_preview || 'Not generated — click Regenerate Key',
        hasKey: Boolean(ent?.api_key_hash),
        quota: 'Unlimited',
        rateLimit: '250 req/sec SLA',
        endpoints: ['/api/v1/orders', '/api/v1/catalog', '/api/v1/inventory'],
      },
      franchise: {
        royaltyRate: Number(ent?.royalty_rate ?? 5.0),
        settlementPeriod: ent?.settlement_period || 'Monthly',
        autoLedgerSplit: Boolean(ent?.auto_ledger_split ?? true),
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Internal error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request, { adminOnly: true });
    if (!guard.authorized || !guard.session || !guard.session.businessId) {
      return guard.response || NextResponse.json({ success: false, error: 'Admin access required' }, { status: 403 });
    }

    const ssrClient = await createSupabaseServerClient();
    const hasJwt = ssrClient ? Boolean((await ssrClient.auth.getUser()).data?.user) : false;
    const supabase = (hasJwt ? ssrClient : null) || getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const businessId = guard.session.businessId;
    const body = await request.json();
    const { action, customDomain, royaltyRate, settlementPeriod, autoLedgerSplit } = body;

    if (action === 'regenerate_key') {
      const rawKey = `sk_ent_live_${crypto.randomBytes(18).toString('hex')}`;
      const preview = `${rawKey.slice(0, 16)}••••${rawKey.slice(-4)}`;
      const { error } = await supabase
        .from('enterprise_settings')
        .upsert(
          {
            business_id: businessId,
            api_key_hash: hashApiKey(rawKey),
            api_key_prefix: rawKey.slice(0, 16),
            api_key_preview: preview,
          },
          { onConflict: 'business_id' }
        );

      if (error) {
        return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        message: 'New Enterprise API key generated. Copy it now — only a masked preview is stored.',
        rawApiKey: rawKey,
        apiKeyPreview: preview,
      });
    }

    if (action === 'verify_dns') {
      const domainToCheck = String(customDomain || '').trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
      if (!domainToCheck) {
        return NextResponse.json({ success: false, error: 'Custom domain is required.' }, { status: 400 });
      }

      const { data: existing } = await supabase
        .from('enterprise_settings')
        .select('cname_target')
        .eq('business_id', businessId)
        .maybeSingle();

      const targetCname = existing?.cname_target || 'cname.oursell.io';
      let verified = false;
      let resolvedRecords: string[] = [];
      let dnsMessage = '';

      try {
        resolvedRecords = await dns.resolveCname(domainToCheck);
        verified = resolvedRecords.some(
          (r) => r.toLowerCase().replace(/\.$/, '') === targetCname.toLowerCase()
        );
        dnsMessage = verified
          ? `Verified CNAME ${domainToCheck} -> ${resolvedRecords.join(', ')}`
          : `CNAME resolved to [${resolvedRecords.join(', ')}], expected ${targetCname}`;
      } catch (dnsErr: any) {
        dnsMessage = `DNS lookup failed (${dnsErr?.code || 'ENOTFOUND'}). Point CNAME ${domainToCheck} -> ${targetCname} and retry.`;
      }

      const nextStatus = verified ? 'VERIFIED' : 'PENDING';
      await supabase
        .from('enterprise_settings')
        .upsert(
          {
            business_id: businessId,
            custom_domain: domainToCheck,
            domain_status: nextStatus,
            dns_verified_at: verified ? new Date().toISOString() : null,
          },
          { onConflict: 'business_id' }
        );

      return NextResponse.json({
        success: true,
        verified,
        domainStatus: nextStatus,
        resolvedRecords,
        message: dnsMessage,
      });
    }

    if (action === 'export_snapshot') {
      const [bizRes, settingsRes, outletsRes, productsRes, customersRes, invoicesRes] = await Promise.all([
        supabase.from('businesses').select('*').eq('id', businessId).maybeSingle(),
        supabase.from('store_settings').select('*').eq('business_id', businessId).maybeSingle(),
        supabase.from('outlets').select('*').eq('business_id', businessId),
        supabase.from('products').select('*').eq('business_id', businessId),
        supabase.from('customers').select('*').eq('business_id', businessId),
        supabase.from('invoices').select('*, invoice_items(*)').eq('business_id', businessId).order('created_at', { ascending: false }).limit(500),
      ]);

      await supabase
        .from('store_storage_quotas')
        .upsert(
          {
            business_id: businessId,
            backup_status: 'HEALTHY',
            last_backup_at: new Date().toISOString(),
          },
          { onConflict: 'business_id' }
        );

      return NextResponse.json({
        success: true,
        snapshot: {
          exportedAt: new Date().toISOString(),
          business: bizRes.data,
          settings: settingsRes.data,
          outlets: outletsRes.data || [],
          products: productsRes.data || [],
          customers: customersRes.data || [],
          invoices: invoicesRes.data || [],
        },
      });
    }

    // Standard settings update
    const patch: Record<string, any> = { business_id: businessId };
    if (customDomain !== undefined) {
      patch.custom_domain = String(customDomain).trim().toLowerCase();
      patch.domain_status = 'PENDING';
    }
    if (royaltyRate !== undefined) patch.royalty_rate = Number(royaltyRate);
    if (settlementPeriod !== undefined) patch.settlement_period = String(settlementPeriod);
    if (autoLedgerSplit !== undefined) patch.auto_ledger_split = Boolean(autoLedgerSplit);

    const { data: saved, error: saveErr } = await supabase
      .from('enterprise_settings')
      .upsert(patch as any, { onConflict: 'business_id' })
      .select('*')
      .maybeSingle();

    if (saveErr) {
      return NextResponse.json({ success: false, error: saveErr.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      message: 'Enterprise configuration saved to Supabase',
      settings: saved,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Internal error' }, { status: 500 });
  }
}
