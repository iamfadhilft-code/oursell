import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext } from '@/lib/auth/connectSession';

const DEFAULT_PREFS = {
  new_private_message: true,
  new_group_message: true,
  incoming_call: true,
  missed_call: true,
  ollie_alerts: true,
  web_push_enabled: false,
};

export async function GET(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { data } = await ctx.supabase
    .from('notification_preferences')
    .select('*')
    .eq('staff_id', ctx.staffId)
    .maybeSingle();

  return NextResponse.json({
    success: true,
    preferences: data || DEFAULT_PREFS,
  });
}

export async function PUT(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  try {
    const body = await request.json();
    const payload = {
      business_id: ctx.businessId,
      staff_id: ctx.staffId,
      new_private_message: body.new_private_message !== false,
      new_group_message: body.new_group_message !== false,
      incoming_call: body.incoming_call !== false,
      missed_call: body.missed_call !== false,
      ollie_alerts: body.ollie_alerts !== false,
      web_push_enabled: Boolean(body.web_push_enabled),
      push_subscription: body.push_subscription || null,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await ctx.supabase
      .from('notification_preferences')
      .upsert(payload, { onConflict: 'staff_id' })
      .select('*')
      .single();

    if (error) throw error;

    return NextResponse.json({ success: true, preferences: data });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to save preferences.' },
      { status: 500 }
    );
  }
}
