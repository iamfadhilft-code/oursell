import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext, isValidUuid } from '@/lib/auth/connectSession';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { id: callId } = await context.params;
  if (!isValidUuid(callId)) {
    return NextResponse.json({ success: false, error: 'Invalid call ID.' }, { status: 400 });
  }

  try {
    const body = await request.json();
    const action = body.action as string;

    // Prefer session-token-verified SECURITY DEFINER RPC (works without SUPABASE_SERVICE_ROLE_KEY)
    if (ctx.session.sessionToken) {
      const { data: rpcRes, error: rpcErr } = await (ctx.supabase as any).rpc(
        'rpc_connect_update_call',
        {
          p_session_token: ctx.session.sessionToken,
          p_call_id: callId,
          p_action: action,
          p_is_muted: typeof body.isMuted === 'boolean' ? body.isMuted : null,
          p_is_camera_on: typeof body.isCameraOn === 'boolean' ? body.isCameraOn : null,
        }
      );
      if (rpcErr) {
        return NextResponse.json(
          { success: false, error: rpcErr.message || 'Failed to update call.' },
          { status: 500 }
        );
      }
      if (rpcRes) {
        return NextResponse.json(rpcRes, { status: rpcRes.success ? 200 : 400 });
      }
    }

    const { data: call } = await ctx.supabase
      .from('calls')
      .select('*')
      .eq('id', callId)
      .eq('business_id', ctx.businessId)
      .maybeSingle();

    if (!call) {
      return NextResponse.json({ success: false, error: 'Call not found.' }, { status: 404 });
    }

    const { data: participant } = await ctx.supabase
      .from('call_participants')
      .select('*')
      .eq('call_id', callId)
      .eq('staff_id', ctx.staffId)
      .maybeSingle();

    if (!participant && call.caller_id !== ctx.staffId) {
      return NextResponse.json({ success: false, error: 'Not a participant in this call.' }, { status: 403 });
    }

    const nowIso = new Date().toISOString();

    if (action === 'accept') {
      await Promise.all([
        ctx.supabase
          .from('calls')
          .update({
            status: 'active',
            answered_at: call.answered_at || nowIso,
          })
          .eq('id', callId),
        ctx.supabase
          .from('call_participants')
          .update({
            status: 'joined',
            joined_at: nowIso,
            is_camera_on: call.call_type === 'video',
          })
          .eq('call_id', callId)
          .eq('staff_id', ctx.staffId),
      ]);
      return NextResponse.json({ success: true, status: 'active' });
    }

    if (action === 'reject') {
      await ctx.supabase
        .from('call_participants')
        .update({ status: 'rejected', left_at: nowIso })
        .eq('call_id', callId)
        .eq('staff_id', ctx.staffId);

      if (!call.is_group) {
        await ctx.supabase
          .from('calls')
          .update({ status: 'rejected', ended_at: nowIso })
          .eq('id', callId);
      }
      return NextResponse.json({ success: true, status: 'rejected' });
    }

    if (action === 'toggle_media') {
      const updates: Record<string, boolean> = {};
      if (typeof body.isMuted === 'boolean') updates.is_muted = body.isMuted;
      if (typeof body.isCameraOn === 'boolean') updates.is_camera_on = body.isCameraOn;

      await ctx.supabase
        .from('call_participants')
        .update(updates)
        .eq('call_id', callId)
        .eq('staff_id', ctx.staffId);
      return NextResponse.json({ success: true });
    }

    if (action === 'leave' || action === 'end' || action === 'missed') {
      if (action === 'leave' && call.is_group && call.caller_id !== ctx.staffId) {
        await ctx.supabase
          .from('call_participants')
          .update({ status: 'left', left_at: nowIso })
          .eq('call_id', callId)
          .eq('staff_id', ctx.staffId);
        return NextResponse.json({ success: true, status: 'left' });
      }

      const finalStatus = action === 'missed' ? 'missed' : 'ended';
      const durationSec = call.answered_at
        ? Math.max(0, Math.round((Date.now() - new Date(call.answered_at).getTime()) / 1000))
        : 0;

      await ctx.supabase
        .from('calls')
        .update({
          status: finalStatus,
          ended_at: nowIso,
          duration_seconds: durationSec,
        })
        .eq('id', callId);

      await ctx.supabase
        .from('call_participants')
        .update({
          status: finalStatus === 'missed' ? 'missed' : 'left',
          left_at: nowIso,
        })
        .eq('call_id', callId)
        .in('status', ['invited', 'joined']);

      // Log missed call notification if missed
      if (finalStatus === 'missed') {
        const { data: invited } = await ctx.supabase
          .from('call_participants')
          .select('staff_id')
          .eq('call_id', callId)
          .neq('staff_id', call.caller_id);

        if (invited && invited.length > 0) {
          await ctx.supabase.from('notifications').insert(
            invited.map((p) => ({
              business_id: ctx.businessId,
              staff_id: p.staff_id,
              type: 'MISSED_CALL',
              title: `Missed ${call.call_type} call`,
              message: `You missed a ${call.call_type} call from ${ctx.session.name}.`,
              action_url: `/communication?tab=calls`,
              metadata: { call_id: callId, caller_id: call.caller_id },
            }))
          );
        }
      }

      // Log call summary in conversation if linked
      if (call.conversation_id) {
        const label =
          finalStatus === 'missed'
            ? `Missed ${call.call_type} call`
            : `${call.call_type === 'video' ? 'Video' : 'Voice'} call ended (${durationSec}s)`;
        await ctx.supabase.from('messages').insert({
          conversation_id: call.conversation_id,
          business_id: ctx.businessId,
          sender_id: call.caller_id,
          content: label,
          message_type: 'call_log',
        });
      }

      return NextResponse.json({ success: true, status: finalStatus, duration_seconds: durationSec });
    }

    return NextResponse.json({ success: false, error: 'Unsupported call action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to update call.' },
      { status: 500 }
    );
  }
}
