import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext, isValidUuid } from '@/lib/auth/connectSession';

export async function POST(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  try {
    const body = await request.json();
    const conversationId = body.conversationId;
    const messageIds: string[] = Array.isArray(body.messageIds)
      ? body.messageIds.filter((id: unknown) => isValidUuid(id))
      : [];

    if (!isValidUuid(conversationId)) {
      return NextResponse.json({ success: false, error: 'Valid conversationId is required.' }, { status: 400 });
    }

    const { data: membership } = await ctx.supabase
      .from('conversation_members')
      .select('id')
      .eq('conversation_id', conversationId)
      .eq('business_id', ctx.businessId)
      .eq('staff_id', ctx.staffId)
      .maybeSingle();

    if (!membership) {
      return NextResponse.json({ success: false, error: 'Access denied.' }, { status: 403 });
    }

    const nowIso = new Date().toISOString();
    await ctx.supabase
      .from('conversation_members')
      .update({ last_read_at: nowIso })
      .eq('id', membership.id);

    if (messageIds.length > 0) {
      await ctx.supabase.from('message_reads').upsert(
        messageIds.map((mid) => ({
          message_id: mid,
          conversation_id: conversationId,
          business_id: ctx.businessId,
          staff_id: ctx.staffId,
          status: 'read',
          read_at: nowIso,
        })),
        { onConflict: 'message_id,staff_id' }
      );
    }

    return NextResponse.json({ success: true, read_at: nowIso });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to mark messages as read.' },
      { status: 500 }
    );
  }
}
