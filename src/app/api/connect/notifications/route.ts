import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext, isValidUuid } from '@/lib/auth/connectSession';

export async function GET(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  try {
    const { data, error } = await ctx.supabase
      .from('notifications')
      .select('*')
      .eq('business_id', ctx.businessId)
      .or(`staff_id.eq.${ctx.staffId},staff_id.is.null`)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) throw error;

    const notifications = data || [];
    const unreadCount = notifications.filter((n) => !n.is_read).length;

    return NextResponse.json({
      success: true,
      notifications,
      unreadCount,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to load notifications.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  try {
    const body = await request.json();
    if (body.markAll) {
      await ctx.supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('business_id', ctx.businessId)
        .or(`staff_id.eq.${ctx.staffId},staff_id.is.null`)
        .eq('is_read', false);

      return NextResponse.json({ success: true });
    }

    if (isValidUuid(body.id)) {
      await ctx.supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', body.id)
        .eq('business_id', ctx.businessId);
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: 'Specify id or markAll.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to update notifications.' },
      { status: 500 }
    );
  }
}
