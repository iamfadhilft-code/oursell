import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { requireStoreSession } from '@/lib/auth/serverSession';

export async function GET(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request);
    if (!guard.authorized || !guard.session) return guard.response!;

    if (!guard.session.sessionToken) {
      return NextResponse.json({
        success: true,
        isLocalOnly: true,
        store: {
          id: guard.session.businessId || guard.session.storeSlug,
          slug: guard.session.storeSlug,
          name: guard.session.storeName,
          currency: guard.session.currency || '₹',
          storeType: guard.session.storeType || 'RETAIL',
        },
        draftConfig: null,
        settings: null,
      });
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_pos_customization', {
      p_session_token: guard.session.sessionToken,
      p_action: 'GET',
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    return NextResponse.json(data);
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load customization' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { action = 'SAVE_DRAFT', config, settings } = body;
    const upperAction = String(action).toUpperCase();

    const guard = await requireStoreSession(request, {
      permissions: upperAction === 'SAVE_SETTINGS' ? ['settings_manage'] : ['manage_store_customization'],
      adminOnly: upperAction === 'SAVE_SETTINGS',
    });
    if (!guard.authorized || !guard.session) return guard.response!;

    if (!guard.session.sessionToken) {
      return NextResponse.json({
        success: true,
        isLocalOnly: true,
        store: {
          id: guard.session.businessId || guard.session.storeSlug,
          slug: guard.session.storeSlug,
          name: guard.session.storeName,
          currency: guard.session.currency || '₹',
          storeType: guard.session.storeType || 'RETAIL',
        },
        draftConfig: upperAction === 'RESTORE_DEFAULT' ? null : config || null,
        settings: settings || null,
      });
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_pos_customization', {
      p_session_token: guard.session.sessionToken,
      p_action: upperAction,
      p_config: config || null,
      p_settings: settings || null,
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
      { success: false, error: err?.message || 'Failed to update customization' },
      { status: 500 }
    );
  }
}
