import { NextRequest, NextResponse } from 'next/server';
import {
  requireConnectContext,
  isValidUuid,
  fetchConnectStaffDirectory,
} from '@/lib/auth/connectSession';

const DEFAULT_MAX_GROUP_PARTICIPANTS = Math.min(
  24,
  Math.max(2, Number(process.env.MAX_GROUP_CALL_PARTICIPANTS || 8))
);

export async function GET(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  try {
    if (ctx.session.sessionToken) {
      const { data: rpcRes, error: rpcErr } = await (ctx.supabase as any).rpc(
        'rpc_connect_list_calls',
        { p_session_token: ctx.session.sessionToken }
      );
      if (!rpcErr && rpcRes?.success) {
        return NextResponse.json(rpcRes);
      }
    }

    const { data: myParticipantRows } = await ctx.supabase
      .from('call_participants')
      .select('call_id')
      .eq('business_id', ctx.businessId)
      .eq('staff_id', ctx.staffId);

    const callIds = Array.from(new Set((myParticipantRows || []).map((p) => p.call_id)));

    let query = ctx.supabase
      .from('calls')
      .select('*')
      .eq('business_id', ctx.businessId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (callIds.length > 0) {
      query = query.or(`caller_id.eq.${ctx.staffId},id.in.(${callIds.join(',')})`);
    } else {
      query = query.eq('caller_id', ctx.staffId);
    }

    const { data: calls, error } = await query;
    if (error) throw error;

    const fetchedIds = (calls || []).map((c) => c.id);
    const [partRes, staffList] = await Promise.all([
      fetchedIds.length > 0
        ? ctx.supabase
            .from('call_participants')
            .select('*')
            .in('call_id', fetchedIds)
            .eq('business_id', ctx.businessId)
        : Promise.resolve({ data: [] }),
      fetchConnectStaffDirectory(ctx, { activeOnly: false }),
    ]);

    const staffMap = new Map(staffList.map((s) => [s.id, s]));

    const enriched = (calls || []).map((c) => ({
      ...c,
      caller: staffMap.get(c.caller_id),
      participants: (partRes.data || [])
        .filter((p) => p.call_id === c.id)
        .map((p) => ({ ...p, staff: staffMap.get(p.staff_id) })),
    }));

    return NextResponse.json({ success: true, calls: enriched });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to load calls.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  try {
    const body = await request.json();
    const callType = body.callType === 'video' ? 'video' : 'voice';
    const conversationId = isValidUuid(body.conversationId) ? body.conversationId : null;
    const participantIds: string[] = Array.isArray(body.participantIds)
      ? body.participantIds.filter((id: unknown) => isValidUuid(id) && id !== ctx.staffId)
      : [];

    if (participantIds.length === 0) {
      return NextResponse.json(
        { success: false, error: 'At least one participant is required to start a call.' },
        { status: 400 }
      );
    }

    const isGroup = Boolean(body.isGroup) || participantIds.length > 1;
    if (participantIds.length + 1 > DEFAULT_MAX_GROUP_PARTICIPANTS) {
      return NextResponse.json(
        {
          success: false,
          error: `Participant limit exceeded (max ${DEFAULT_MAX_GROUP_PARTICIPANTS} participants per call).`,
        },
        { status: 400 }
      );
    }

    // Use session-token-verified SECURITY DEFINER RPC first (works without SUPABASE_SERVICE_ROLE_KEY)
    if (ctx.session.sessionToken) {
      const { data: rpcRes, error: rpcErr } = await (ctx.supabase as any).rpc(
        'rpc_connect_start_call',
        {
          p_session_token: ctx.session.sessionToken,
          p_call_type: callType,
          p_participant_ids: participantIds,
          p_is_group: isGroup,
          p_conversation_id: conversationId,
          p_max_participants: DEFAULT_MAX_GROUP_PARTICIPANTS,
        }
      );
      if (rpcErr) {
        return NextResponse.json(
          { success: false, error: rpcErr.message || 'Failed to start call.' },
          { status: 500 }
        );
      }
      if (rpcRes) {
        if (rpcRes.success && rpcRes.call) {
          return NextResponse.json(rpcRes);
        }
        return NextResponse.json(rpcRes, { status: 400 });
      }
    }

    // Verify all participants belong to this business
    const allActiveStaff = await fetchConnectStaffDirectory(ctx, { activeOnly: true });
    const participantSet = new Set(participantIds);
    const validIds = allActiveStaff.filter((s) => participantSet.has(s.id)).map((s) => s.id);
    if (validIds.length === 0) {
      return NextResponse.json({ success: false, error: 'No valid participants found.' }, { status: 404 });
    }

    const nowIso = new Date().toISOString();
    const { data: call, error: callErr } = await ctx.supabase
      .from('calls')
      .insert({
        business_id: ctx.businessId,
        conversation_id: conversationId,
        caller_id: ctx.staffId,
        call_type: callType,
        is_group: isGroup,
        status: 'ringing',
        max_participants: DEFAULT_MAX_GROUP_PARTICIPANTS,
        started_at: nowIso,
      })
      .select('*')
      .single();

    if (callErr || !call) {
      const msg = (callErr as any)?.message || 'Failed to create call.';
      const isRls = (callErr as any)?.code === '42501' || msg.toLowerCase().includes('row-level security');
      if (isRls) {
        return NextResponse.json(
          {
            success: false,
            code: 'SERVICE_ROLE_REQUIRED',
            error: 'Voice/video calls require SUPABASE_SERVICE_ROLE_KEY in server environment variables.',
          },
          { status: 503 }
        );
      }
      throw new Error(msg);
    }

    await ctx.supabase.from('call_participants').insert([
      {
        call_id: call.id,
        business_id: ctx.businessId,
        staff_id: ctx.staffId,
        status: 'joined',
        is_muted: false,
        is_camera_on: callType === 'video',
        joined_at: nowIso,
      },
      ...validIds.map((sid) => ({
        call_id: call.id,
        business_id: ctx.businessId,
        staff_id: sid,
        status: 'invited',
        is_muted: false,
        is_camera_on: false,
      })),
    ]);

    // Send incoming call notifications
    await ctx.supabase.from('notifications').insert(
      validIds.map((sid) => ({
        business_id: ctx.businessId,
        staff_id: sid,
        type: callType === 'video' ? 'INCOMING_VIDEO_CALL' : 'INCOMING_VOICE_CALL',
        title: `Incoming ${callType} call`,
        message: `${ctx.session.name} is calling you${isGroup ? ' (Group Call)' : ''}.`,
        action_url: `/communication?tab=calls&callId=${call.id}`,
        metadata: { call_id: call.id, caller_id: ctx.staffId, call_type: callType, is_group: isGroup },
      }))
    );

    return NextResponse.json({ success: true, call });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to initiate call.' },
      { status: 500 }
    );
  }
}
