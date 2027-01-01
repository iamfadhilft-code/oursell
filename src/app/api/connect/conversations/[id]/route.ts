import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext, isValidUuid } from '@/lib/auth/connectSession';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { id: conversationId } = await context.params;
  if (!isValidUuid(conversationId)) {
    return NextResponse.json({ success: false, error: 'Invalid conversation ID.' }, { status: 400 });
  }

  try {
    const body = await request.json();

    if (ctx.session.sessionToken) {
      const action = typeof body.action === 'string' ? body.action : '';
      const { data: rpcRes, error: rpcErr } = await (ctx.supabase as any).rpc(
        'rpc_connect_update_conversation',
        {
          p_session_token: ctx.session.sessionToken,
          p_conversation_id: conversationId,
          p_action: action,
          p_payload: body,
        }
      );
      if (rpcErr) {
        return NextResponse.json(
          { success: false, error: rpcErr.message || 'Failed to update conversation.' },
          { status: 500 }
        );
      }
      if (rpcRes) {
        if (rpcRes.success) {
          return NextResponse.json(rpcRes);
        }
        const status =
          rpcRes.code === 'UNAUTHORIZED'
            ? 401
            : rpcRes.code === 'FORBIDDEN'
            ? 403
            : rpcRes.code === 'NOT_FOUND'
            ? 404
            : 400;
        return NextResponse.json(rpcRes, { status });
      }
    }

    const { data: conv } = await ctx.supabase
      .from('conversations')
      .select('*')
      .eq('id', conversationId)
      .eq('business_id', ctx.businessId)
      .maybeSingle();

    if (!conv) {
      return NextResponse.json({ success: false, error: 'Conversation not found.' }, { status: 404 });
    }

    const { data: myMembership } = await ctx.supabase
      .from('conversation_members')
      .select('*')
      .eq('conversation_id', conversationId)
      .eq('staff_id', ctx.staffId)
      .maybeSingle();

    if (!myMembership) {
      return NextResponse.json({ success: false, error: 'You are not a member of this conversation.' }, { status: 403 });
    }

    // Any member can update their own mute preference
    if (body.action === 'mute') {
      const mutedUntil = body.mutedUntil || null;
      await ctx.supabase
        .from('conversation_members')
        .update({ muted_until: mutedUntil })
        .eq('id', myMembership.id);
      return NextResponse.json({ success: true });
    }

    if (conv.type !== 'group') {
      return NextResponse.json(
        { success: false, error: 'Only group conversations can be edited.' },
        { status: 400 }
      );
    }

    const isGroupAdmin = myMembership.role === 'admin' || ctx.isAdmin;
    if (!isGroupAdmin) {
      return NextResponse.json(
        { success: false, error: 'Group admin or store admin privileges are required.' },
        { status: 403 }
      );
    }

    if (body.action === 'update_info') {
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof body.name === 'string' && body.name.trim().length >= 2) {
        updates.name = body.name.trim().slice(0, 80);
      }
      if (typeof body.description === 'string') {
        updates.description = body.description.trim().slice(0, 300) || null;
      }
      if (typeof body.avatar_url === 'string') {
        updates.avatar_url = body.avatar_url.trim() || null;
      }

      const { data: updated, error } = await ctx.supabase
        .from('conversations')
        .update(updates)
        .eq('id', conversationId)
        .select('*')
        .single();

      if (error) throw error;
      return NextResponse.json({ success: true, conversation: updated });
    }

    if (body.action === 'add_members' && Array.isArray(body.staffIds)) {
      const candidateIds = body.staffIds.filter((id: unknown) => isValidUuid(id));
      if (candidateIds.length === 0) {
        return NextResponse.json({ success: false, error: 'No valid staff IDs provided.' }, { status: 400 });
      }

      const { data: validStaff } = await ctx.supabase
        .from('staff_records')
        .select('id, name')
        .eq('business_id', ctx.businessId)
        .eq('is_active', true)
        .in('id', candidateIds);

      const { data: existingMembers } = await ctx.supabase
        .from('conversation_members')
        .select('staff_id')
        .eq('conversation_id', conversationId);

      const existingSet = new Set((existingMembers || []).map((m) => m.staff_id));
      const toAdd = (validStaff || []).filter((s) => !existingSet.has(s.id));

      if (toAdd.length > 0) {
        await ctx.supabase.from('conversation_members').insert(
          toAdd.map((s) => ({
            conversation_id: conversationId,
            business_id: ctx.businessId,
            staff_id: s.id,
            role: 'member',
          }))
        );

        await ctx.supabase.from('notifications').insert(
          toAdd.map((s) => ({
            business_id: ctx.businessId,
            staff_id: s.id,
            type: 'GROUP_ADDED',
            title: `Added to ${conv.name || 'Group'}`,
            message: `${ctx.session.name} added you to ${conv.name || 'a group chat'}.`,
            action_url: `/communication?conversationId=${conversationId}`,
            metadata: { conversation_id: conversationId },
          }))
        );
      }

      return NextResponse.json({ success: true, addedCount: toAdd.length });
    }

    if (body.action === 'remove_member' && isValidUuid(body.staffId)) {
      if (body.staffId === conv.created_by && !ctx.isAdmin) {
        return NextResponse.json(
          { success: false, error: 'Cannot remove the group creator.' },
          { status: 403 }
        );
      }
      await ctx.supabase
        .from('conversation_members')
        .delete()
        .eq('conversation_id', conversationId)
        .eq('staff_id', body.staffId);

      return NextResponse.json({ success: true });
    }

    if (body.action === 'set_member_role' && isValidUuid(body.staffId)) {
      const nextRole = body.role === 'admin' ? 'admin' : 'member';
      await ctx.supabase
        .from('conversation_members')
        .update({ role: nextRole })
        .eq('conversation_id', conversationId)
        .eq('staff_id', body.staffId);

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to update conversation.' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { id: conversationId } = await context.params;
  if (!isValidUuid(conversationId)) {
    return NextResponse.json({ success: false, error: 'Invalid conversation ID.' }, { status: 400 });
  }

  if (ctx.session.sessionToken) {
    const { data: rpcRes, error: rpcErr } = await (ctx.supabase as any).rpc(
      'rpc_connect_update_conversation',
      {
        p_session_token: ctx.session.sessionToken,
        p_conversation_id: conversationId,
        p_action: 'leave',
        p_payload: {},
      }
    );
    if (rpcErr) {
      return NextResponse.json(
        { success: false, error: rpcErr.message || 'Failed to leave group.' },
        { status: 500 }
      );
    }
    if (rpcRes) {
      return NextResponse.json(rpcRes, { status: rpcRes.success ? 200 : 400 });
    }
  }

  // Leave group
  await ctx.supabase
    .from('conversation_members')
    .delete()
    .eq('conversation_id', conversationId)
    .eq('business_id', ctx.businessId)
    .eq('staff_id', ctx.staffId);

  return NextResponse.json({ success: true });
}
