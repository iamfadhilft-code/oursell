import { NextRequest, NextResponse } from 'next/server';
import { requireConnectContext, checkRateLimit, isValidUuid } from '@/lib/auth/connectSession';
import { isR2Configured, createR2PresignedDownloadUrl } from '@/lib/r2/client';

export async function GET(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const { searchParams } = new URL(request.url);
  const conversationId = searchParams.get('conversationId');
  const before = searchParams.get('before');
  const search = (searchParams.get('search') || '').trim();
  const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') || 40)));

  if (!conversationId || !isValidUuid(conversationId)) {
    return NextResponse.json({ success: false, error: 'Valid conversationId is required.' }, { status: 400 });
  }

  // Prefer session-token-verified SECURITY DEFINER RPC (works without SUPABASE_SERVICE_ROLE_KEY)
  if (ctx.session.sessionToken) {
    const { data: rpcRes, error: rpcErr } = await (ctx.supabase as any).rpc(
      'rpc_connect_list_messages',
      {
        p_session_token: ctx.session.sessionToken,
        p_conversation_id: conversationId,
        p_limit: limit,
        p_before: before || null,
        p_search: search || null,
      }
    );
    if (!rpcErr && rpcRes?.success) {
      const rawMessages: any[] = rpcRes.messages || [];
      const storageFileIds = Array.from(
        new Set(
          rawMessages
            .flatMap((m) => (Array.isArray(m.attachments) ? m.attachments : []))
            .map((a: any) => a?.storage_file_id)
            .filter((id: unknown): id is string => isValidUuid(id))
        )
      );

      const bucketByFileId = new Map<string, string>();
      if (isR2Configured && storageFileIds.length > 0) {
        const { data: grantRes } = await (ctx.supabase as any).rpc(
          'rpc_storage_grant_download_batch',
          {
            p_session_token: ctx.session.sessionToken,
            p_file_ids: storageFileIds,
          }
        );
        for (const row of grantRes?.files || []) {
          if (row.id && row.r2_bucket) {
            bucketByFileId.set(row.id, row.r2_bucket);
          }
        }
      }

      const signedMessages = await Promise.all(
        rawMessages.map(async (m) => {
          if (!Array.isArray(m.attachments) || m.attachments.length === 0) return m;
          const signedAttachments = await Promise.all(
            m.attachments.map(async (att: any) => {
              let signedUrl: string | undefined;
              if (isR2Configured && att.r2_key) {
                try {
                  const bucket =
                    (att.storage_file_id ? bucketByFileId.get(att.storage_file_id) : undefined) ||
                    'communication';
                  signedUrl = await createR2PresignedDownloadUrl({
                    key: att.r2_key,
                    bucket,
                    fileName: att.file_name,
                    inline: true,
                    expiresInSeconds: 900,
                    supabase: ctx.supabase,
                  });
                } catch {
                  signedUrl = undefined;
                }
              }
              return { ...att, signed_url: signedUrl };
            })
          );
          return { ...m, attachments: signedAttachments };
        })
      );

      return NextResponse.json({
        success: true,
        messages: signedMessages,
        hasMore: rawMessages.length === limit,
      });
    }
  }

  // Verify membership strictly
  const { data: membership } = await ctx.supabase
    .from('conversation_members')
    .select('id')
    .eq('conversation_id', conversationId)
    .eq('business_id', ctx.businessId)
    .eq('staff_id', ctx.staffId)
    .maybeSingle();

  if (!membership) {
    return NextResponse.json(
      { success: false, error: 'Access denied. You are not a participant in this conversation.' },
      { status: 403 }
    );
  }

  try {
    let query = ctx.supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .eq('business_id', ctx.businessId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (before) {
      query = query.lt('created_at', before);
    }
    if (search) {
      query = query.ilike('content', `%${search}%`).is('deleted_at', null);
    }

    const { data: rows, error } = await query;
    if (error) throw error;

    const msgList = (rows || []).reverse();
    const msgIds = msgList.map((m) => m.id);

    // Fetch attachments & reads for these messages
    const [attRes, readRes, staffRes] = await Promise.all([
      msgIds.length > 0
        ? ctx.supabase
            .from('message_attachments')
            .select('*')
            .in('message_id', msgIds)
            .eq('business_id', ctx.businessId)
        : Promise.resolve({ data: [] }),
      msgIds.length > 0
        ? ctx.supabase
            .from('message_reads')
            .select('*')
            .in('message_id', msgIds)
            .eq('business_id', ctx.businessId)
        : Promise.resolve({ data: [] }),
      ctx.supabase
        .from('staff_records')
        .select('id, name, role, avatar_url, employee_id')
        .eq('business_id', ctx.businessId),
    ]);

    const staffMap = new Map((staffRes.data || []).map((s) => [s.id, s]));
    const msgById = new Map(msgList.map((m) => [m.id, m]));

    // Sign Supabase Storage URLs for attachments
    const storageFileIds = Array.from(
      new Set((attRes.data || []).map((a) => a.storage_file_id).filter(Boolean) as string[])
    );
    const bucketByFileId = new Map<string, string>();
    if (storageFileIds.length > 0) {
      const { data: sfRows } = await ctx.supabase
        .from('storage_files')
        .select('id, r2_bucket')
        .in('id', storageFileIds)
        .eq('business_id', ctx.businessId);
      for (const row of sfRows || []) {
        if (row.id && row.r2_bucket) {
          bucketByFileId.set(row.id, row.r2_bucket);
        }
      }
    }

    const attachmentsWithUrls = await Promise.all(
      (attRes.data || []).map(async (att) => {
        let signedUrl: string | undefined;
        if (isR2Configured && att.r2_key) {
          try {
            const bucket =
              (att.storage_file_id ? bucketByFileId.get(att.storage_file_id) : undefined) ||
              'communication';
            signedUrl = await createR2PresignedDownloadUrl({
              key: att.r2_key,
              bucket,
              fileName: att.file_name,
              inline: true,
              expiresInSeconds: 900,
              supabase: ctx.supabase,
            });
          } catch {
            signedUrl = undefined;
          }
        }
        return { ...att, signed_url: signedUrl };
      })
    );

    const messages = msgList.map((m) => {
      const replyTarget = m.reply_to_id ? msgById.get(m.reply_to_id) : null;
      return {
        ...m,
        sender: staffMap.get(m.sender_id),
        reply_to: replyTarget
          ? {
              id: replyTarget.id,
              sender_id: replyTarget.sender_id,
              sender_name: staffMap.get(replyTarget.sender_id)?.name || 'Staff',
              content: replyTarget.deleted_at ? 'Message deleted' : replyTarget.content,
              message_type: replyTarget.message_type,
            }
          : null,
        attachments: attachmentsWithUrls.filter((a) => a.message_id === m.id),
        reads: (readRes.data || []).filter((r) => r.message_id === m.id),
      };
    });

    return NextResponse.json({
      success: true,
      messages,
      hasMore: (rows || []).length === limit,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to load messages.' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireConnectContext(request);
  if (!auth.ok) return auth.response;
  const { ctx } = auth;

  const rl = checkRateLimit(`msg:${ctx.staffId}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: `Rate limit exceeded. Try again in ${rl.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const conversationId = body.conversationId;
    const content = typeof body.content === 'string' ? body.content.trim() : '';
    const messageType = ['text', 'image', 'file', 'call_log'].includes(body.messageType)
      ? body.messageType
      : 'text';
    const replyToId = isValidUuid(body.replyToId) ? body.replyToId : null;
    const attachments: Array<{
      storageFileId?: string;
      r2Key: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
    }> = Array.isArray(body.attachments) ? body.attachments : [];

    if (!isValidUuid(conversationId)) {
      return NextResponse.json({ success: false, error: 'Valid conversationId is required.' }, { status: 400 });
    }
    if (!content && attachments.length === 0) {
      return NextResponse.json({ success: false, error: 'Message cannot be empty.' }, { status: 400 });
    }
    if (content.length > 5000) {
      return NextResponse.json({ success: false, error: 'Message exceeds 5000 character limit.' }, { status: 400 });
    }

    // Fast path for messages (including attachments) via session-token-verified SECURITY DEFINER RPC
    if (ctx.session.sessionToken) {
      const { data: rpcRes, error: rpcErr } = await (ctx.supabase as any).rpc(
        'rpc_connect_send_message',
        {
          p_session_token: ctx.session.sessionToken,
          p_conversation_id: conversationId,
          p_content: content,
          p_message_type: messageType,
          p_reply_to_id: replyToId,
          p_attachments: attachments.length > 0 ? attachments : null,
        }
      );
      if (rpcErr) {
        return NextResponse.json(
          { success: false, error: rpcErr.message || 'Failed to send message.' },
          { status: 500 }
        );
      }
      if (rpcRes) {
        return NextResponse.json(rpcRes, { status: rpcRes.success ? 200 : 400 });
      }
    }

    // Verify membership
    const { data: membership } = await ctx.supabase
      .from('conversation_members')
      .select('id')
      .eq('conversation_id', conversationId)
      .eq('business_id', ctx.businessId)
      .eq('staff_id', ctx.staffId)
      .maybeSingle();

    if (!membership) {
      return NextResponse.json(
        { success: false, error: 'You are not a member of this conversation.' },
        { status: 403 }
      );
    }

    const { data: conv } = await ctx.supabase
      .from('conversations')
      .select('id, type, name')
      .eq('id', conversationId)
      .single();

    const { data: msg, error: insertErr } = await ctx.supabase
      .from('messages')
      .insert({
        conversation_id: conversationId,
        business_id: ctx.businessId,
        sender_id: ctx.staffId,
        content: content || null,
        message_type: messageType,
        reply_to_id: replyToId,
      })
      .select('*')
      .single();

    if (insertErr || !msg) throw insertErr || new Error('Failed to send message.');

    // Link attachments if provided
    if (attachments.length > 0) {
      await ctx.supabase.from('message_attachments').insert(
        attachments.map((a) => ({
          message_id: msg.id,
          conversation_id: conversationId,
          business_id: ctx.businessId,
          storage_file_id: isValidUuid(a.storageFileId) ? a.storageFileId : null,
          r2_key: a.r2Key,
          file_name: a.fileName,
          mime_type: a.mimeType,
          size_bytes: Number(a.sizeBytes || 0),
        }))
      );
    }

    const previewText = content
      ? content.slice(0, 120)
      : attachments.length > 0
      ? `📎 ${attachments[0].fileName}`
      : 'New message';

    // Update conversation preview + sender's last_read_at
    await Promise.all([
      ctx.supabase
        .from('conversations')
        .update({
          last_message_at: msg.created_at,
          last_message_preview: previewText,
          updated_at: msg.created_at,
        })
        .eq('id', conversationId),
      ctx.supabase
        .from('conversation_members')
        .update({ last_read_at: msg.created_at })
        .eq('conversation_id', conversationId)
        .eq('staff_id', ctx.staffId),
    ]);

    // Notify other members
    const { data: otherMembers } = await ctx.supabase
      .from('conversation_members')
      .select('staff_id, muted_until')
      .eq('conversation_id', conversationId)
      .neq('staff_id', ctx.staffId);

    const now = new Date();
    const recipients = (otherMembers || []).filter(
      (m) => !m.muted_until || new Date(m.muted_until) <= now
    );

    if (recipients.length > 0) {
      const notifType = conv?.type === 'group' ? 'GROUP_MESSAGE' : 'PRIVATE_MESSAGE';
      const title =
        conv?.type === 'group'
          ? `${ctx.session.name} in ${conv.name || 'Group'}`
          : `New message from ${ctx.session.name}`;

      await ctx.supabase.from('notifications').insert(
        recipients.map((r) => ({
          business_id: ctx.businessId,
          staff_id: r.staff_id,
          type: notifType,
          title,
          message: previewText,
          action_url: `/communication?conversationId=${conversationId}`,
          metadata: {
            conversation_id: conversationId,
            message_id: msg.id,
            sender_id: ctx.staffId,
          },
        }))
      );
    }

    return NextResponse.json({ success: true, message: msg });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to send message.' },
      { status: 500 }
    );
  }
}
