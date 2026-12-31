import { NextRequest, NextResponse } from 'next/server';
import { requireStoreSession } from '@/lib/auth/serverSession';
import { createSupabaseServerClient, getSupabaseServerClient } from '@/lib/supabase/server';
import { deriveLegacyOpeningHours, normalizeOperatingHours } from '@/lib/schedule';

const DEFAULT_HOURS = {
  monday: { open: '09:00', close: '22:00', closed: false },
  tuesday: { open: '09:00', close: '22:00', closed: false },
  wednesday: { open: '09:00', close: '22:00', closed: false },
  thursday: { open: '09:00', close: '22:00', closed: false },
  friday: { open: '09:00', close: '22:00', closed: false },
  saturday: { open: '09:00', close: '23:00', closed: false },
  sunday: { open: '10:00', close: '21:00', closed: false },
};

async function getDbClient() {
  const ssr = await createSupabaseServerClient();
  const hasUser = ssr ? Boolean((await ssr.auth.getUser()).data?.user) : false;
  return (hasUser ? ssr : null) || getSupabaseServerClient();
}

export async function GET(request: NextRequest) {
  const guard = await requireStoreSession(request);
  if (!guard.authorized || !guard.session?.businessId) {
    return guard.response || NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = await getDbClient();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
  }

  const businessId = guard.session.businessId;
  const [bizRes, settingsRes] = await Promise.all([
    supabase.from('businesses').select('*').eq('id', businessId).maybeSingle(),
    supabase.from('store_settings').select('*').eq('business_id', businessId).maybeSingle(),
  ]);

  if (bizRes.error) {
    return NextResponse.json({ success: false, error: bizRes.error.message }, { status: 500 });
  }
  if (!bizRes.data) {
    return NextResponse.json({ success: false, error: 'Business record not found' }, { status: 404 });
  }

  const biz = bizRes.data;
  const st = settingsRes.data;

  return NextResponse.json({
    success: true,
    settings: {
      businessId: biz.id,
      slug: biz.slug,
      name: biz.name,
      legalName: st?.legal_name || biz.legal_name || biz.name,
      businessCategory: biz.business_category || 'General Retail',
      storeType: biz.store_type === 'FOOD' ? 'FOOD' : 'RETAIL',
      ownerName: biz.owner_name,
      contactEmail: biz.contact_email,
      phone: st?.phone || biz.contact_phone || '',
      address: st?.address || biz.address || '',
      gstin: st?.gstin || biz.gstin || '',
      logoUrl: biz.logo_url || '',
      coverImageUrl: biz.cover_image_url || '',
      currency: biz.currency || '₹',
      taxRateDefault: Number(biz.tax_rate_default ?? 5),
      taxInclusive: st?.tax_inclusive ?? true,
      upiVpa: st?.upi_vpa || `${biz.slug}@upi`,
      upiMerchantName: st?.upi_merchant_name || biz.name,
      receiptPaperSize: st?.receipt_paper_size === '58mm' ? '58mm' : '80mm',
      receiptHeader: st?.receipt_header || `Welcome to ${biz.name}`,
      receiptFooter: st?.receipt_footer || 'Thank you for shopping with us! Visit again.',
      defaultLanguage: st?.default_language || 'en',
      kioskSoundEnabled: st?.kiosk_sound_enabled ?? true,
      allowGuestOrders: st?.allow_guest_orders ?? true,
      paymentMode: st?.payment_mode || 'BOTH',
      operatingHours: st?.operating_hours || st?.opening_hours || DEFAULT_HOURS,
      updatedAt: st?.updated_at || biz.updated_at,
    },
  });
}

export async function PUT(request: NextRequest) {
  const guard = await requireStoreSession(request, { adminOnly: true });
  if (!guard.authorized || !guard.session?.businessId) {
    return guard.response || NextResponse.json({ success: false, error: 'Admin access required' }, { status: 403 });
  }

  const supabase = await getDbClient();
  if (!supabase) {
    return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
  }

  const businessId = guard.session.businessId;
  const body = await request.json();

  const bizPatch: Record<string, any> = {};
  if (body.name !== undefined) bizPatch.name = String(body.name).trim();
  if (body.legalName !== undefined) bizPatch.legal_name = String(body.legalName).trim();
  if (body.gstin !== undefined) bizPatch.gstin = String(body.gstin).trim();
  if (body.address !== undefined) bizPatch.address = String(body.address).trim();
  if (body.phone !== undefined) bizPatch.contact_phone = String(body.phone).trim();
  if (body.logoUrl !== undefined) bizPatch.logo_url = body.logoUrl || null;
  if (body.coverImageUrl !== undefined) bizPatch.cover_image_url = body.coverImageUrl || null;
  if (body.currency !== undefined) bizPatch.currency = String(body.currency).trim() || '₹';
  if (body.taxRateDefault !== undefined) bizPatch.tax_rate_default = Number(body.taxRateDefault);
  if (body.businessCategory !== undefined) bizPatch.business_category = String(body.businessCategory);
  if (body.storeType !== undefined) bizPatch.store_type = body.storeType === 'FOOD' ? 'FOOD' : 'RETAIL';

  if (Object.keys(bizPatch).length > 0) {
    const { error: bizErr } = await (supabase as any).from('businesses').update(bizPatch).eq('id', businessId);
    if (bizErr) {
      return NextResponse.json({ success: false, error: bizErr.message }, { status: 500 });
    }
  }

  const settingsPatch: Record<string, any> = { business_id: businessId };
  if (body.legalName !== undefined) settingsPatch.legal_name = String(body.legalName).trim();
  if (body.gstin !== undefined) settingsPatch.gstin = String(body.gstin).trim();
  if (body.address !== undefined) settingsPatch.address = String(body.address).trim();
  if (body.phone !== undefined) settingsPatch.phone = String(body.phone).trim();
  if (body.upiVpa !== undefined) settingsPatch.upi_vpa = String(body.upiVpa).trim();
  if (body.upiMerchantName !== undefined) settingsPatch.upi_merchant_name = String(body.upiMerchantName).trim();
  if (body.receiptPaperSize !== undefined) {
    settingsPatch.receipt_paper_size = body.receiptPaperSize === '58mm' ? '58mm' : '80mm';
  }
  if (body.receiptHeader !== undefined) settingsPatch.receipt_header = String(body.receiptHeader);
  if (body.receiptFooter !== undefined) settingsPatch.receipt_footer = String(body.receiptFooter);
  if (body.taxInclusive !== undefined) settingsPatch.tax_inclusive = Boolean(body.taxInclusive);
  if (body.defaultLanguage !== undefined) settingsPatch.default_language = String(body.defaultLanguage);
  if (body.kioskSoundEnabled !== undefined) settingsPatch.kiosk_sound_enabled = Boolean(body.kioskSoundEnabled);
  if (body.allowGuestOrders !== undefined) settingsPatch.allow_guest_orders = Boolean(body.allowGuestOrders);
  if (body.paymentMode !== undefined) settingsPatch.payment_mode = String(body.paymentMode);
  if (body.operatingHours !== undefined) {
    const normalizedHours = normalizeOperatingHours(body.operatingHours);
    settingsPatch.operating_hours = normalizedHours;
    settingsPatch.opening_hours = deriveLegacyOpeningHours(normalizedHours);
  }

  const { error: setErr } = await supabase
    .from('store_settings')
    .upsert(settingsPatch as any, { onConflict: 'business_id' });

  if (setErr) {
    return NextResponse.json({ success: false, error: setErr.message }, { status: 500 });
  }

  return GET(request);
}
