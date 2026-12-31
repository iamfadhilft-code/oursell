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

    const { data, error } = await (supabase as any).rpc('rpc_barcode_templates_manage', {
      p_session_token: guard.session.sessionToken,
      p_action: 'LIST',
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    if (!data?.success) {
      return NextResponse.json(data, { status: 401 });
    }
    return NextResponse.json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to list templates.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request, {
      permissions: ['manage_barcode_products', 'manage_inventory', 'inventory_edit', 'settings_manage'],
    });
    if (!guard.authorized || !guard.session) return guard.response!;

    const body = await request.json();
    const action = String(body?.action || 'CREATE').toUpperCase();
    const templateId = body?.templateId || null;

    if (!['CREATE', 'DUPLICATE', 'SET_DEFAULT', 'RESTORE_DEFAULTS'].includes(action)) {
      return NextResponse.json({ success: false, error: 'Unsupported template action.' }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable.' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_barcode_templates_manage', {
      p_session_token: guard.session.sessionToken,
      p_action: action,
      p_template_id: templateId,
      p_payload: body?.payload || body || {},
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    if (!data?.success) {
      return NextResponse.json(data, { status: 400 });
    }
    return NextResponse.json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Template operation failed.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request, {
      permissions: ['manage_barcode_products', 'manage_inventory', 'inventory_edit', 'settings_manage'],
    });
    if (!guard.authorized || !guard.session) return guard.response!;

    const body = await request.json();
    const templateId = String(body?.id || body?.templateId || '').trim();
    if (!templateId) {
      return NextResponse.json({ success: false, error: 'Template ID is required.' }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable.' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_barcode_templates_manage', {
      p_session_token: guard.session.sessionToken,
      p_action: 'UPDATE',
      p_template_id: templateId,
      p_payload: body?.payload || body,
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    if (!data?.success) {
      return NextResponse.json(data, { status: 400 });
    }
    return NextResponse.json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update template.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const guard = await requireStoreSession(request, {
      permissions: ['manage_barcode_products', 'manage_inventory', 'inventory_edit', 'settings_manage'],
    });
    if (!guard.authorized || !guard.session) return guard.response!;

    const { searchParams } = new URL(request.url);
    const id = (searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json({ success: false, error: 'Template ID is required.' }, { status: 400 });
    }

    const supabase = getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({ success: false, error: 'Database unavailable.' }, { status: 503 });
    }

    const { data, error } = await (supabase as any).rpc('rpc_barcode_templates_manage', {
      p_session_token: guard.session.sessionToken,
      p_action: 'DELETE',
      p_template_id: id,
    });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }
    if (!data?.success) {
      return NextResponse.json(data, { status: 400 });
    }
    return NextResponse.json(data);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to delete template.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
