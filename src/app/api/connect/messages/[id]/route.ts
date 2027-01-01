import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext, isValidUuid } from '@/lib/auth/connectSession';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { id: messageId } = await context.params;
  if (!isValidUuid(messageId)) {
    return NextResponse.json({ success: false, error: 'Invalid message ID.' }, { status: 400 });
  }

  try {
    const body = await request.json();

    // Prefer session-token-verified SECURITY DEFINER RPC (works without SUPABASE_SERVICE_ROLE_KEY)
    if (ctx.session.sessionToken) {
      const action = typeof body.action === 'string' ? body.action : '';
      const { data: rpcRes, error: rpcErr } = await (ctx.supabase as any).rpc(
        'rpc_connect_update_message',
        {
          p_session_token: ctx.session.sessionToken,
          p_message_id: messageId,
          p_action: action,
          p_content: typeof body.content === 'string' ? body.content : null,
          p_emoji: typeof body.emoji === 'string' ? body.emoji : null,
        }
      );
      if (rpcErr) {
        return NextResponse.json(
          { success: false, error: rpcErr.message || 'Failed to update message.' },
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

    const { data: msg } = await ctx.supabase
      .from('messages')
      .select('*')
      .eq('id', messageId)
      .eq('business_id', ctx.businessId)
      .maybeSingle();

    if (!msg) {
      return NextResponse.json({ success: false, error: 'Message not found.' }, { status: 404 });
    }

    const { data: membership } = await ctx.supabase
      .from('conversation_members')
      .select('role')
      .eq('conversation_id', msg.conversation_id)
      .eq('staff_id', ctx.staffId)
      .maybeSingle();

    if (!membership) {
      return NextResponse.json({ success: false, error: 'Access denied.' }, { status: 403 });
    }

    if (body.action === 'edit') {
      if (msg.sender_id !== ctx.staffId) {
        return NextResponse.json({ success: false, error: 'You can only edit your own messages.' }, { status: 403 });
      }
      const newContent = typeof body.content === 'string' ? body.content.trim() : '';
      if (!newContent) {
        return NextResponse.json({ success: false, error: 'Content cannot be empty.' }, { status: 400 });
      }
      const { data: updated, error } = await ctx.supabase
        .from('messages')
        .update({
          content: newContent,
          edited_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', messageId)
        .select('*')
        .single();
      if (error) throw error;
      return NextResponse.json({ success: true, message: updated });
    }

    if (body.action === 'react' && typeof body.emoji === 'string') {
      const emoji = body.emoji.trim().slice(0, 8);
      if (!emoji) {
        return NextResponse.json({ success: false, error: 'Invalid emoji.' }, { status: 400 });
      }
      const reactions = (msg.reactions || {}) as Record<string, string[]>;
      const list = Array.isArray(reactions[emoji]) ? [...reactions[emoji]] : [];
      const idx = list.indexOf(ctx.staffId);
      if (idx >= 0) {
        list.splice(idx, 1);
      } else {
        list.push(ctx.staffId);
      }
      const nextReactions = { ...reactions };
      if (list.length === 0) {
        delete nextReactions[emoji];
      } else {
        nextReactions[emoji] = list;
      }

      const { data: updated, error } = await ctx.supabase
        .from('messages')
        .update({ reactions: nextReactions, updated_at: new Date().toISOString() })
        .eq('id', messageId)
        .select('*')
        .single();
      if (error) throw error;
      return NextResponse.json({ success: true, message: updated });
    }

    if (body.action === 'pin') {
      const nextPinned = !msg.is_pinned;
      const { data: updated, error } = await ctx.supabase
        .from('messages')
        .update({
          is_pinned: nextPinned,
          pinned_by: nextPinned ? ctx.staffId : null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', messageId)
        .select('*')
        .single();
      if (error) throw error;
      return NextResponse.json({ success: true, message: updated });
    }

    return NextResponse.json({ success: false, error: 'Unsupported action.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to update message.' },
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

  const { id: messageId } = await context.params;
  if (!isValidUuid(messageId)) {
    return NextResponse.json({ success: false, error: 'Invalid message ID.' }, { status: 400 });
  }

  // Prefer session-token-verified SECURITY DEFINER RPC (works without SUPABASE_SERVICE_ROLE_KEY)
  if (ctx.session.sessionToken) {
    const { data: rpcRes, error: rpcErr } = await (ctx.supabase as any).rpc(
      'rpc_connect_update_message',
      {
        p_session_token: ctx.session.sessionToken,
        p_message_id: messageId,
        p_action: 'delete',
        p_content: null,
        p_emoji: null,
      }
    );
    if (rpcErr) {
      return NextResponse.json(
        { success: false, error: rpcErr.message || 'Failed to delete message.' },
        { status: 500 }
      );
    }
    if (rpcRes) {
      if (rpcRes.success) {
        return NextResponse.json({ success: true, message: rpcRes.message });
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

  const { data: msg } = await ctx.supabase
    .from('messages')
    .select('*')
    .eq('id', messageId)
    .eq('business_id', ctx.businessId)
    .maybeSingle();

  if (!msg) {
    return NextResponse.json({ success: false, error: 'Message not found.' }, { status: 404 });
  }

  const { data: membership } = await ctx.supabase
    .from('conversation_members')
    .select('role')
    .eq('conversation_id', msg.conversation_id)
    .eq('staff_id', ctx.staffId)
    .maybeSingle();

  if (!membership) {
    return NextResponse.json({ success: false, error: 'Access denied.' }, { status: 403 });
  }

  const canDelete = msg.sender_id === ctx.staffId || membership.role === 'admin' || ctx.isAdmin;
  if (!canDelete) {
    return NextResponse.json(
      { success: false, error: 'You do not have permission to delete this message.' },
      { status: 403 }
    );
  }

  await ctx.supabase
    .from('messages')
    .update({
      content: null,
      deleted_at: new Date().toISOString(),
      deleted_by: ctx.staffId,
      is_pinned: false,
      updated_at: new Date().toISOString(),
    })
    .eq('id', messageId);

  return NextResponse.json({ success: true });
}
