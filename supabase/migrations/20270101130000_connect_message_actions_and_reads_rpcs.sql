-- ==============================================================================
-- OURSELL — CONNECT MESSAGE ACTIONS, READ RECEIPTS, CONVERSATION UPDATES & LIST
-- Session-token-verified SECURITY DEFINER RPCs so React, Pin, Edit, Delete,
-- Reply quotes, Read receipts, and Group management work without
-- SUPABASE_SERVICE_ROLE_KEY.
-- ==============================================================================

-- 1. Message actions: edit, react, pin, delete
CREATE OR REPLACE FUNCTION public.rpc_connect_update_message(
    p_session_token TEXT,
    p_message_id UUID,
    p_action TEXT,
    p_content TEXT DEFAULT NULL,
    p_emoji TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sess RECORD;
    v_msg RECORD;
    v_member_role TEXT;
    v_is_biz_admin BOOLEAN;
    v_now TIMESTAMPTZ := NOW();
    v_new_content TEXT;
    v_emoji TEXT;
    v_reactions JSONB;
    v_list JSONB;
    v_next_list JSONB;
    v_updated RECORD;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'UNAUTHORIZED', 'error', 'Unauthorized session.');
    END IF;

    v_is_biz_admin := v_sess.staff_role IN ('STORE_ADMIN', 'SUPER_ADMIN');

    SELECT * INTO v_msg
    FROM public.messages
    WHERE id = p_message_id
      AND business_id = v_sess.business_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'NOT_FOUND', 'error', 'Message not found.');
    END IF;

    SELECT cm.role INTO v_member_role
    FROM public.conversation_members cm
    WHERE cm.conversation_id = v_msg.conversation_id
      AND cm.staff_id = v_sess.staff_id
      AND cm.business_id = v_sess.business_id
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'FORBIDDEN', 'error', 'Access denied.');
    END IF;

    IF p_action = 'edit' THEN
        IF v_msg.sender_id <> v_sess.staff_id THEN
            RETURN jsonb_build_object('success', FALSE, 'code', 'FORBIDDEN', 'error', 'You can only edit your own messages.');
        END IF;
        v_new_content := TRIM(COALESCE(p_content, ''));
        IF v_new_content = '' THEN
            RETURN jsonb_build_object('success', FALSE, 'code', 'INVALID', 'error', 'Content cannot be empty.');
        END IF;

        UPDATE public.messages
        SET content = v_new_content,
            edited_at = v_now,
            updated_at = v_now
        WHERE id = p_message_id
        RETURNING * INTO v_updated;

        RETURN jsonb_build_object('success', TRUE, 'message', to_jsonb(v_updated));

    ELSIF p_action = 'react' THEN
        v_emoji := LEFT(TRIM(COALESCE(p_emoji, '')), 16);
        IF v_emoji = '' THEN
            RETURN jsonb_build_object('success', FALSE, 'code', 'INVALID', 'error', 'Invalid emoji.');
        END IF;

        v_reactions := COALESCE(v_msg.reactions, '{}'::JSONB);
        v_list := CASE WHEN jsonb_typeof(v_reactions->v_emoji) = 'array' THEN v_reactions->v_emoji ELSE '[]'::JSONB END;

        IF v_list ? v_sess.staff_id::TEXT THEN
            SELECT COALESCE(jsonb_agg(val), '[]'::JSONB)
            INTO v_next_list
            FROM jsonb_array_elements_text(v_list) AS val
            WHERE val <> v_sess.staff_id::TEXT;
        ELSE
            v_next_list := v_list || to_jsonb(v_sess.staff_id::TEXT);
        END IF;

        IF jsonb_array_length(v_next_list) = 0 THEN
            v_reactions := v_reactions - v_emoji;
        ELSE
            v_reactions := jsonb_set(v_reactions, ARRAY[v_emoji], v_next_list, TRUE);
        END IF;

        UPDATE public.messages
        SET reactions = v_reactions,
            updated_at = v_now
        WHERE id = p_message_id
        RETURNING * INTO v_updated;

        RETURN jsonb_build_object('success', TRUE, 'message', to_jsonb(v_updated));

    ELSIF p_action = 'pin' THEN
        UPDATE public.messages
        SET is_pinned = NOT COALESCE(v_msg.is_pinned, FALSE),
            pinned_by = CASE WHEN NOT COALESCE(v_msg.is_pinned, FALSE) THEN v_sess.staff_id ELSE NULL END,
            updated_at = v_now
        WHERE id = p_message_id
        RETURNING * INTO v_updated;

        RETURN jsonb_build_object('success', TRUE, 'message', to_jsonb(v_updated));

    ELSIF p_action = 'delete' THEN
        IF v_msg.sender_id <> v_sess.staff_id AND COALESCE(v_member_role, 'member') <> 'admin' AND NOT v_is_biz_admin THEN
            RETURN jsonb_build_object('success', FALSE, 'code', 'FORBIDDEN', 'error', 'You do not have permission to delete this message.');
        END IF;

        UPDATE public.messages
        SET content = NULL,
            deleted_at = v_now,
            deleted_by = v_sess.staff_id,
            is_pinned = FALSE,
            updated_at = v_now
        WHERE id = p_message_id
        RETURNING * INTO v_updated;

        RETURN jsonb_build_object('success', TRUE, 'message', to_jsonb(v_updated));
    END IF;

    RETURN jsonb_build_object('success', FALSE, 'code', 'INVALID', 'error', 'Unsupported action.');
END;
$$;

-- 2. Mark messages read
CREATE OR REPLACE FUNCTION public.rpc_connect_mark_messages_read(
    p_session_token TEXT,
    p_conversation_id UUID,
    p_message_ids UUID[] DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sess RECORD;
    v_mem_id UUID;
    v_now TIMESTAMPTZ := NOW();
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'UNAUTHORIZED', 'error', 'Unauthorized session.');
    END IF;

    SELECT id INTO v_mem_id
    FROM public.conversation_members
    WHERE conversation_id = p_conversation_id
      AND business_id = v_sess.business_id
      AND staff_id = v_sess.staff_id
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'FORBIDDEN', 'error', 'Access denied.');
    END IF;

    UPDATE public.conversation_members
    SET last_read_at = v_now
    WHERE id = v_mem_id;

    IF p_message_ids IS NOT NULL AND COALESCE(array_length(p_message_ids, 1), 0) > 0 THEN
        INSERT INTO public.message_reads (message_id, conversation_id, business_id, staff_id, status, read_at)
        SELECT m.id, p_conversation_id, v_sess.business_id, v_sess.staff_id, 'read', v_now
        FROM public.messages m
        WHERE m.conversation_id = p_conversation_id
          AND m.business_id = v_sess.business_id
          AND m.id = ANY(p_message_ids)
        ON CONFLICT (message_id, staff_id) DO UPDATE SET
            status = 'read',
            read_at = v_now;
    END IF;

    RETURN jsonb_build_object('success', TRUE, 'read_at', v_now);
END;
$$;

-- 3. Conversation updates: mute, update_info, add_members, remove_member, set_member_role, leave
CREATE OR REPLACE FUNCTION public.rpc_connect_update_conversation(
    p_session_token TEXT,
    p_conversation_id UUID,
    p_action TEXT,
    p_payload JSONB DEFAULT '{}'::JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sess RECORD;
    v_conv RECORD;
    v_mem RECORD;
    v_is_biz_admin BOOLEAN;
    v_is_group_admin BOOLEAN;
    v_target_staff_id UUID;
    v_updated RECORD;
    v_added_count INTEGER := 0;
    v_sid UUID;
    v_staff_name TEXT;
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'UNAUTHORIZED', 'error', 'Unauthorized session.');
    END IF;

    IF p_action = 'leave' THEN
        DELETE FROM public.conversation_members
        WHERE conversation_id = p_conversation_id
          AND business_id = v_sess.business_id
          AND staff_id = v_sess.staff_id;
        RETURN jsonb_build_object('success', TRUE);
    END IF;

    SELECT * INTO v_conv
    FROM public.conversations
    WHERE id = p_conversation_id
      AND business_id = v_sess.business_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'NOT_FOUND', 'error', 'Conversation not found.');
    END IF;

    SELECT * INTO v_mem
    FROM public.conversation_members
    WHERE conversation_id = p_conversation_id
      AND staff_id = v_sess.staff_id
      AND business_id = v_sess.business_id
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'FORBIDDEN', 'error', 'You are not a member of this conversation.');
    END IF;

    IF p_action = 'mute' THEN
        UPDATE public.conversation_members
        SET muted_until = CASE
            WHEN COALESCE(p_payload->>'mutedUntil', '') <> '' THEN (p_payload->>'mutedUntil')::TIMESTAMPTZ
            ELSE NULL
        END
        WHERE id = v_mem.id;
        RETURN jsonb_build_object('success', TRUE);
    END IF;

    IF v_conv.type <> 'group' THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'INVALID', 'error', 'Only group conversations can be edited.');
    END IF;

    v_is_biz_admin := v_sess.staff_role IN ('STORE_ADMIN', 'SUPER_ADMIN');
    v_is_group_admin := (v_mem.role = 'admin') OR v_is_biz_admin;
    IF NOT v_is_group_admin THEN
        RETURN jsonb_build_object('success', FALSE, 'code', 'FORBIDDEN', 'error', 'Group admin or store admin privileges are required.');
    END IF;

    IF p_action = 'update_info' THEN
        UPDATE public.conversations
        SET name = CASE
                WHEN LENGTH(TRIM(COALESCE(p_payload->>'name', ''))) >= 2 THEN LEFT(TRIM(p_payload->>'name'), 80)
                ELSE name
            END,
            description = CASE
                WHEN p_payload ? 'description' THEN NULLIF(LEFT(TRIM(COALESCE(p_payload->>'description', '')), 300), '')
                ELSE description
            END,
            avatar_url = CASE
                WHEN p_payload ? 'avatar_url' THEN NULLIF(TRIM(COALESCE(p_payload->>'avatar_url', '')), '')
                ELSE avatar_url
            END,
            updated_at = NOW()
        WHERE id = p_conversation_id
        RETURNING * INTO v_updated;
        RETURN jsonb_build_object('success', TRUE, 'conversation', to_jsonb(v_updated));

    ELSIF p_action = 'add_members' THEN
        IF jsonb_typeof(p_payload->'staffIds') = 'array' THEN
            FOR v_sid, v_staff_name IN
                SELECT sr.id, sr.name
                FROM public.staff_records sr
                WHERE sr.business_id = v_sess.business_id
                  AND sr.is_active = TRUE
                  AND sr.id IN (
                      SELECT val::UUID
                      FROM jsonb_array_elements_text(p_payload->'staffIds') AS val
                      WHERE val ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                  )
                  AND NOT EXISTS (
                      SELECT 1 FROM public.conversation_members cm
                      WHERE cm.conversation_id = p_conversation_id
                        AND cm.staff_id = sr.id
                  )
            LOOP
                INSERT INTO public.conversation_members (conversation_id, business_id, staff_id, role)
                VALUES (p_conversation_id, v_sess.business_id, v_sid, 'member')
                ON CONFLICT DO NOTHING;

                INSERT INTO public.notifications (business_id, staff_id, type, title, message, action_url, metadata)
                VALUES (
                    v_sess.business_id, v_sid, 'GROUP_ADDED',
                    'Added to ' || COALESCE(v_conv.name, 'Group'),
                    v_sess.staff_name || ' added you to ' || COALESCE(v_conv.name, 'a group chat') || '.',
                    '/communication?conversationId=' || p_conversation_id::TEXT,
                    jsonb_build_object('conversation_id', p_conversation_id)
                );
                v_added_count := v_added_count + 1;
            END LOOP;
        END IF;
        RETURN jsonb_build_object('success', TRUE, 'addedCount', v_added_count);

    ELSIF p_action = 'remove_member' THEN
        IF (p_payload->>'staffId') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            v_target_staff_id := (p_payload->>'staffId')::UUID;
            IF v_target_staff_id = v_conv.created_by AND NOT v_is_biz_admin THEN
                RETURN jsonb_build_object('success', FALSE, 'code', 'FORBIDDEN', 'error', 'Cannot remove the group creator.');
            END IF;
            DELETE FROM public.conversation_members
            WHERE conversation_id = p_conversation_id
              AND staff_id = v_target_staff_id
              AND business_id = v_sess.business_id;
            RETURN jsonb_build_object('success', TRUE);
        END IF;
        RETURN jsonb_build_object('success', FALSE, 'code', 'INVALID', 'error', 'Invalid staffId.');

    ELSIF p_action = 'set_member_role' THEN
        IF (p_payload->>'staffId') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
            v_target_staff_id := (p_payload->>'staffId')::UUID;
            UPDATE public.conversation_members
            SET role = CASE WHEN p_payload->>'role' = 'admin' THEN 'admin' ELSE 'member' END
            WHERE conversation_id = p_conversation_id
              AND staff_id = v_target_staff_id
              AND business_id = v_sess.business_id;
            RETURN jsonb_build_object('success', TRUE);
        END IF;
        RETURN jsonb_build_object('success', FALSE, 'code', 'INVALID', 'error', 'Invalid staffId.');
    END IF;

    RETURN jsonb_build_object('success', FALSE, 'code', 'INVALID', 'error', 'Unsupported action.');
END;
$$;

-- 4. Upgrade rpc_connect_list_messages to include reply_to, reads, pagination, and search
DROP FUNCTION IF EXISTS public.rpc_connect_list_messages(TEXT, UUID, INTEGER);

CREATE OR REPLACE FUNCTION public.rpc_connect_list_messages(
    p_session_token TEXT,
    p_conversation_id UUID,
    p_limit INTEGER DEFAULT 60,
    p_before TIMESTAMPTZ DEFAULT NULL,
    p_search TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sess RECORD;
    v_is_member BOOLEAN;
    v_msgs JSONB;
    v_search TEXT := NULLIF(TRIM(COALESCE(p_search, '')), '');
BEGIN
    SELECT * INTO v_sess FROM public._get_valid_staff_session(p_session_token) LIMIT 1;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Unauthorized session.');
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM public.conversation_members
        WHERE conversation_id = p_conversation_id
          AND staff_id = v_sess.staff_id
          AND business_id = v_sess.business_id
    ) INTO v_is_member;

    IF NOT v_is_member THEN
        RETURN jsonb_build_object('success', FALSE, 'error', 'Not a member of this conversation.');
    END IF;

    SELECT COALESCE(jsonb_agg(row_json ORDER BY created_at ASC), '[]'::JSONB)
    INTO v_msgs
    FROM (
        SELECT m.created_at,
               to_jsonb(m) || jsonb_build_object(
                   'sender', (
                       SELECT jsonb_build_object(
                           'id', s.id, 'business_id', s.business_id, 'employee_id', s.employee_id,
                           'name', s.name, 'email', s.email, 'role', s.role,
                           'avatar_url', s.avatar_url, 'outlet_id', s.outlet_id, 'is_active', s.is_active
                       )
                       FROM public.staff_records s WHERE s.id = m.sender_id
                   ),
                   'reply_to', CASE
                       WHEN m.reply_to_id IS NOT NULL THEN (
                           SELECT jsonb_build_object(
                               'id', rm.id,
                               'sender_id', rm.sender_id,
                               'sender_name', COALESCE(rs.name, 'Staff'),
                               'content', CASE WHEN rm.deleted_at IS NOT NULL THEN 'Message deleted' ELSE rm.content END,
                               'message_type', rm.message_type
                           )
                           FROM public.messages rm
                           LEFT JOIN public.staff_records rs ON rs.id = rm.sender_id
                           WHERE rm.id = m.reply_to_id
                       )
                       ELSE NULL
                   END,
                   'attachments', COALESCE((
                       SELECT jsonb_agg(to_jsonb(ma))
                       FROM public.message_attachments ma WHERE ma.message_id = m.id
                   ), '[]'::JSONB),
                   'reads', COALESCE((
                       SELECT jsonb_agg(to_jsonb(mr))
                       FROM public.message_reads mr WHERE mr.message_id = m.id
                   ), '[]'::JSONB)
               ) AS row_json
        FROM public.messages m
        WHERE m.conversation_id = p_conversation_id
          AND m.business_id = v_sess.business_id
          AND (p_before IS NULL OR m.created_at < p_before)
          AND (v_search IS NULL OR (m.deleted_at IS NULL AND m.content ILIKE '%' || v_search || '%'))
        ORDER BY m.created_at DESC
        LIMIT LEAST(200, GREATEST(1, COALESCE(p_limit, 60)))
    ) sub;

    IF p_before IS NULL AND v_search IS NULL THEN
        UPDATE public.conversation_members
        SET last_read_at = NOW()
        WHERE conversation_id = p_conversation_id AND staff_id = v_sess.staff_id;
    END IF;

    RETURN jsonb_build_object('success', TRUE, 'messages', v_msgs);
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_connect_update_message(TEXT, UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_connect_update_message(TEXT, UUID, TEXT, TEXT, TEXT) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_connect_mark_messages_read(TEXT, UUID, UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_connect_mark_messages_read(TEXT, UUID, UUID[]) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_connect_update_conversation(TEXT, UUID, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_connect_update_conversation(TEXT, UUID, TEXT, JSONB) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.rpc_connect_list_messages(TEXT, UUID, INTEGER, TIMESTAMPTZ, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_connect_list_messages(TEXT, UUID, INTEGER, TIMESTAMPTZ, TEXT) TO anon, authenticated;
