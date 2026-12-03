import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';

const ALLOWED_PUBLIC_CATEGORIES = ['Cafe', 'Restaurant', 'Supermarket', 'Hypermarket'] as const;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      name,
      slug,
      category,
      adminEmail,
      adminPassword,
      adminName,
      planId,
      shortDescription,
      phone,
      currency,
    } = body;

    if (!name || !slug || !adminEmail || !adminPassword) {
      return NextResponse.json(
        { success: false, error: 'Store name, slug, admin email, and password are required.' },
        { status: 400 }
      );
    }

    const normalizedCat = ALLOWED_PUBLIC_CATEGORIES.find(
      (c) => c.toLowerCase() === String(category || '').trim().toLowerCase()
    );
    if (!normalizedCat) {
      return NextResponse.json(
        {
          success: false,
          error: 'Store category must be one of: Cafe, Restaurant, Supermarket, Hypermarket.',
        },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_create_store_record', {
      p_name: name,
      p_slug: slug,
      p_category: normalizedCat,
      p_admin_email: adminEmail,
      p_admin_password: adminPassword,
      p_admin_name: adminName || 'Store Administrator',
      p_plan_id: planId || 'starter',
      p_short_description: shortDescription || null,
      p_phone: phone || null,
      p_currency: currency || 'â‚¹',
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    if (!data?.success) {
      return NextResponse.json(
        { success: false, error: data?.error || 'Could not create store' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      business: data.business,
      planId: data.planId,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Store registration error' },
      { status: 500 }
    );
  }
}
