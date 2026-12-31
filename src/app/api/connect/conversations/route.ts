import { NextRequest, NextResponse } from 'next/server';
import {
  requireConnectContext,
  isValidUuid,
  fetchConnectStaffDirectory,
} from '@/lib/auth/connectSession';

export async function GET(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  try {
    if (ctx.session.sessionToken) {
      const { data: rpcRes, error: rpcErr } = await (ctx.supabase as any).rpc(
        'rpc_connect_list_conversations',
        { p_session_token: ctx.session.sessionToken }
      );
      if (!rpcErr && rpcRes?.success && Array.isArray(rpcRes.conversations)) {
        const conversations = rpcRes.conversations.map((c: any) => ({
          ...c,
          other_member:
            c.type === 'direct'
              ? (c.members || []).find((m: any) => m.staff_id !== ctx.staffId)?.staff || null
              : null,
        }));
        return NextResponse.json({ success: true, conversations });
      }
    }

    // 1. Find all conversation_ids the current staff member belongs to
    const { data: myMemberships, error: memErr } = await ctx.supabase
      .from('conversation_members')
      .select('conversation_id, last_read_at, role')
      .eq('business_id', ctx.businessId)
      .eq('staff_id', ctx.staffId);

    if (memErr) throw memErr;

    const convIds = (myMemberships || []).map((m) => m.conversation_id);
    if (convIds.length === 0) {
      return NextResponse.json({ success: true, conversations: [] });
    }

    const lastReadMap = new Map((myMemberships || []).map((m) => [m.conversation_id, m.last_read_at]));

    // 2. Fetch conversations
    const { data: convRows, error: convErr } = await ctx.supabase
      .from('conversations')
      .select('*')
      .eq('business_id', ctx.businessId)
      .in('id', convIds)
      .order('last_message_at', { ascending: false, nullsFirst: false });

    if (convErr) throw convErr;

    // 3. Fetch all members for these conversations
    const { data: allMembers } = await ctx.supabase
      .from('conversation_members')
      .select('*')
      .eq('business_id', ctx.businessId)
      .in('conversation_id', convIds);

    // 4. Fetch staff directory & presence
    const staffRows = await fetchConnectStaffDirectory(ctx, { activeOnly: false });

    const { data: presenceRows } = await ctx.supabase
      .from('user_presence')
      .select('staff_id, status, last_seen_at')
      .eq('business_id', ctx.businessId);

    const nowMs = Date.now();
    const presenceMap = new Map(
      (presenceRows || []).map((p) => {
        const isStale = nowMs - new Date(p.last_seen_at).getTime() > 90_000;
        return [
          p.staff_id,
          {
            status: isStale && p.status === 'online' ? 'offline' : p.status,
            last_seen_at: p.last_seen_at,
          },
        ];
      })
    );

    const staffMap = new Map(
      (staffRows || []).map((s) => [
        s.id,
        {
          ...s,
          presence: presenceMap.get(s.id) || { status: 'offline', last_seen_at: new Date(0).toISOString() },
        },
      ])
    );

    // 5. Compute unread counts efficiently
    const { data: recentMessages } = await ctx.supabase
      .from('messages')
      .select('id, conversation_id, sender_id, created_at')
      .eq('business_id', ctx.businessId)
      .in('conversation_id', convIds)
      .is('deleted_at', null)
      .neq('sender_id', ctx.staffId)
      .order('created_at', { ascending: false })
      .limit(500);

    const unreadCounts = new Map<string, number>();
    for (const msg of recentMessages || []) {
      const lastRead = lastReadMap.get(msg.conversation_id);
      if (!lastRead || new Date(msg.created_at) > new Date(lastRead)) {
        unreadCounts.set(msg.conversation_id, (unreadCounts.get(msg.conversation_id) || 0) + 1);
      }
    }

    const conversations = (convRows || []).map((c) => {
      const members = (allMembers || [])
        .filter((m) => m.conversation_id === c.id)
        .map((m) => ({
          ...m,
          staff: staffMap.get(m.staff_id),
        }));

      const otherMember =
        c.type === 'direct'
          ? members.find((m) => m.staff_id !== ctx.staffId)?.staff || null
          : null;

      return {
        ...c,
        members,
        other_member: otherMember,
        unread_count: unreadCounts.get(c.id) || 0,
      };
    });

    return NextResponse.json({ success: true, conversations });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to load conversations.' },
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
    const type = body.type === 'group' ? 'group' : 'direct';

    // Prefer session-token-verified SECURITY DEFINER RPC (works without SUPABASE_SERVICE_ROLE_KEY)
    if (ctx.session.sessionToken) {
      const { data: rpcRes, error: rpcErr } = await (ctx.supabase as any).rpc(
        'rpc_connect_create_conversation',
        {
          p_session_token: ctx.session.sessionToken,
          p_type: type,
          p_target_staff_id: type === 'direct' && isValidUuid(body.targetStaffId) ? body.targetStaffId : null,
          p_member_ids: Array.isArray(body.memberIds)
            ? body.memberIds.filter((id: unknown) => isValidUuid(id))
            : [],
          p_name: typeof body.name === 'string' ? body.name : null,
          p_description: typeof body.description === 'string' ? body.description : null,
        }
      );
      if (!rpcErr && rpcRes) {
        return NextResponse.json(rpcRes, { status: rpcRes.success ? 200 : 400 });
      }
    }

    if (type === 'direct') {
      const targetStaffId = body.targetStaffId;
      if (!isValidUuid(targetStaffId) || targetStaffId === ctx.staffId) {
        return NextResponse.json(
          { success: false, error: 'Valid targetStaffId is required for a private chat.' },
          { status: 400 }
        );
      }

      // Verify target staff belongs to same business
      const allActiveStaff = await fetchConnectStaffDirectory(ctx, { activeOnly: true });
      const targetStaff = allActiveStaff.find((s) => s.id === targetStaffId);

      if (!targetStaff) {
        return NextResponse.json(
          { success: false, error: 'Staff member not found in your shop.' },
          { status: 404 }
        );
      }

      // Check if direct conversation already exists between these two staff members
      const { data: myDms } = await ctx.supabase
        .from('conversation_members')
        .select('conversation_id')
        .eq('business_id', ctx.businessId)
        .eq('staff_id', ctx.staffId);

      const myConvIds = (myDms || []).map((m) => m.conversation_id);
      if (myConvIds.length > 0) {
        const { data: sharedDms } = await ctx.supabase
          .from('conversation_members')
          .select('conversation_id')
          .eq('business_id', ctx.businessId)
          .eq('staff_id', targetStaffId)
          .in('conversation_id', myConvIds);

        const sharedIds = (sharedDms || []).map((m) => m.conversation_id);
        if (sharedIds.length > 0) {
          const { data: existingDirect } = await ctx.supabase
            .from('conversations')
            .select('*')
            .eq('business_id', ctx.businessId)
            .eq('type', 'direct')
            .in('id', sharedIds)
            .limit(1)
            .maybeSingle();

          if (existingDirect) {
            return NextResponse.json({ success: true, conversation: existingDirect, existing: true });
          }
        }
      }

      // Create new direct conversation
      const { data: newConv, error: convErr } = await ctx.supabase
        .from('conversations')
        .insert({
          business_id: ctx.businessId,
          type: 'direct',
          created_by: ctx.staffId,
        })
        .select('*')
        .single();

      if (convErr || !newConv) throw convErr || new Error('Failed to create conversation.');

      await ctx.supabase.from('conversation_members').insert([
        {
          conversation_id: newConv.id,
          business_id: ctx.businessId,
          staff_id: ctx.staffId,
          role: 'member',
        },
        {
          conversation_id: newConv.id,
          business_id: ctx.businessId,
          staff_id: targetStaffId,
          role: 'member',
        },
      ]);

      return NextResponse.json({ success: true, conversation: newConv, existing: false });
    }

    // Group creation: require Admin or Manager/staff_manage permission
    const canCreateGroup =
      ctx.isAdmin ||
      (Array.isArray(ctx.session.permissions) &&
        (ctx.session.permissions.includes('all') ||
          ctx.session.permissions.includes('staff_manage')));

    if (!canCreateGroup) {
      return NextResponse.json(
        { success: false, error: 'Only store admins or managers can create staff groups.' },
        { status: 403 }
      );
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length < 2 || name.length > 80) {
      return NextResponse.json(
        { success: false, error: 'Group name must be between 2 and 80 characters.' },
        { status: 400 }
      );
    }

    const description = typeof body.description === 'string' ? body.description.trim().slice(0, 300) : null;
    const isShopWide = Boolean(body.isShopWide);
    const requestedMembers: string[] = Array.isArray(body.memberIds)
      ? body.memberIds.filter((id: unknown) => isValidUuid(id))
      : [];

    let memberIds: string[] = [];
    const allActiveStaff = await fetchConnectStaffDirectory(ctx, { activeOnly: true });
    if (isShopWide) {
      memberIds = allActiveStaff.map((s) => s.id);
    } else {
      // Validate all requested members belong to this business
      if (requestedMembers.length > 0) {
        const reqSet = new Set(requestedMembers);
        memberIds = allActiveStaff.filter((s) => reqSet.has(s.id)).map((s) => s.id);
      }
    }

    const uniqueMemberIds = Array.from(new Set([ctx.staffId, ...memberIds]));

    const { data: newGroup, error: groupErr } = await ctx.supabase
      .from('conversations')
      .insert({
        business_id: ctx.businessId,
        type: 'group',
        name,
        description,
        is_shop_wide: isShopWide,
        created_by: ctx.staffId,
        last_message_at: new Date().toISOString(),
        last_message_preview: `${ctx.session.name} created group "${name}"`,
      })
      .select('*')
      .single();

    if (groupErr || !newGroup) throw groupErr || new Error('Failed to create group.');

    await ctx.supabase.from('conversation_members').insert(
      uniqueMemberIds.map((sid) => ({
        conversation_id: newGroup.id,
        business_id: ctx.businessId,
        staff_id: sid,
        role: sid === ctx.staffId ? 'admin' : 'member',
      }))
    );

    // System message & notifications for added members
    await ctx.supabase.from('messages').insert({
      conversation_id: newGroup.id,
      business_id: ctx.businessId,
      sender_id: ctx.staffId,
      content: `${ctx.session.name} created the group "${name}"`,
      message_type: 'system',
    });

    const otherMembers = uniqueMemberIds.filter((sid) => sid !== ctx.staffId);
    if (otherMembers.length > 0) {
      await ctx.supabase.from('notifications').insert(
        otherMembers.map((sid) => ({
          business_id: ctx.businessId,
          staff_id: sid,
          type: 'GROUP_ADDED',
          title: `Added to ${name}`,
          message: `${ctx.session.name} added you to the group "${name}".`,
          action_url: `/communication?conversationId=${newGroup.id}`,
          metadata: { conversation_id: newGroup.id, added_by: ctx.staffId },
        }))
      );
    }

    return NextResponse.json({ success: true, conversation: newGroup });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to create conversation.' },
      { status: 500 }
    );
  }
}
